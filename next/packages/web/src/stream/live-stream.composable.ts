import { onScopeDispose, toRaw, toValue, type DeepReadonly, type MaybeRefOrGetter } from 'vue';
import { until } from '@vueuse/core';
import { cloneDeep } from 'lodash-es';
import type {
  IStreamClient,
  IStreamFilter,
  IStreamHistory,
  IStreamState,
} from '@lyvely/legacy-interface';
import type { LiveEntityName, LiveModel, LiveSubscription } from '@lyvely/core/shared';
import { useLiveEntities } from '../live/composables/use-live-entities';
import type { LiveEntityChange } from '../live/live-sync';
import { useStream, type IStreamViewOptions } from './stream.composable';

export interface LiveStreamOptions<TModel extends { id: string }, E extends LiveEntityName> {
  /** What the stream shows. Its `snapshot` is ignored: the stream loads its own pages and only applies changes. */
  subscription: MaybeRefOrGetter<LiveSubscription<E>>;
  /** Converts a synced model, which is shared and readonly. Defaults to a deep copy. */
  fromLive?: (model: DeepReadonly<LiveModel<E>>) => TModel;
  /** Called for every change, before it is applied. */
  onChange?: (change: LiveEntityChange<E>) => void;
  /** A reload failed. Defaults to logging it. */
  onError?: (error: unknown) => void;
}

/**
 * A stream whose loaded entries follow a live subscription: upserts are placed by `sortKey` or removed if the
 * stream's filter rejects them, removes are applied, and missed changes reload the stream. Changes before the
 * stream is initialized, or during a reload, may not be in what it loads, so they reload it again.
 */
export function useLiveStream<
  TModel extends { id: string },
  TFilter extends IStreamFilter,
  E extends LiveEntityName,
>(
  streamOptions: IStreamViewOptions<TFilter, TModel> & { sortKey: (model: TModel) => number },
  client: IStreamClient<TModel, TFilter, IStreamState, any>,
  live: LiveStreamOptions<TModel, E>
) {
  const stream = useStream<TModel, TFilter>(streamOptions, client);
  const fromLive = live.fromLive ?? ((model) => cloneDeep(toRaw(model)) as unknown as TModel);
  let accepting = false;
  let reloadRequested = false;
  let reloading: Promise<void> | undefined;

  useLiveEntities(
    () => ({ ...toValue(live.subscription), snapshot: false }) as LiveSubscription<E>,
    onLiveChange
  );
  onScopeDispose(() => {
    accepting = false;
  });

  function onLiveChange(change: LiveEntityChange<E>) {
    live.onChange?.(change);
    if (change.type === 'resync' || !accepting || reloading) {
      void requestReload();
      return;
    }
    if (change.type === 'remove') {
      stream.removeEntry(change.id);
      return;
    }
    const model = fromLive(change.model);
    if (!stream.filter.value.test(model)) {
      stream.removeEntry(model.id);
      return;
    }
    void stream.upsertEntry(model);
  }

  /** Reloads once loading pages finished; requests made meanwhile reload it once more. */
  function requestReload(): Promise<void> {
    reloadRequested = true;
    if (!accepting) return Promise.resolve();
    reloading ??= (async () => {
      try {
        while (reloadRequested && accepting) {
          await until(stream.isLoading).toBe(false);
          reloadRequested = false;
          await stream.reload();
        }
      } catch (error) {
        (live.onError ?? console.error)(error);
      } finally {
        reloading = undefined;
      }
    })();
    return reloading;
  }

  /** Starts applying changes; reloads if some arrived while loading. */
  function accept() {
    accepting = true;
    if (reloadRequested) void requestReload();
  }

  async function init() {
    accepting = false;
    await stream.init();
    accept();
  }

  async function restore(history: IStreamHistory<TModel, any, TFilter, any, any>) {
    accepting = false;
    await stream.restore(history);
    accept();
  }

  return { ...stream, init, restore, requestReload };
}
