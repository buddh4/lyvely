import {
  computed,
  getCurrentScope,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue';
import {
  liveSubscriptionKey,
  type LiveEntityName,
  type LiveSubscription,
} from '@lyvely/core/shared';
import { useLiveSyncStore } from '../stores/live-sync.store';
import type { LiveChangeListener, LiveEntitiesSubscription } from '../live-sync';

/**
 * Watches the entities matching a subscription. Reactive subscriptions resubscribe when they change; disposal
 * releases only this consumer's reference. `onChange` receives each change, e.g. for subscriptions without a
 * snapshot, which only deliver changes.
 */
export function useLiveEntities<E extends LiveEntityName>(
  options: MaybeRefOrGetter<LiveSubscription<E>>,
  onChange?: LiveChangeListener<E>
) {
  if (!getCurrentScope()) {
    throw new Error('useLiveEntities must be called within a Vue effect scope');
  }
  const store = useLiveSyncStore();
  const current = shallowRef<LiveEntitiesSubscription<E>>();
  let stopped = false;
  const stopWatch = watch(
    () => liveSubscriptionKey(toValue(options)),
    () => {
      const next = store.subscribe(toValue(options), onChange);
      current.value?.unsubscribe();
      current.value = next;
    },
    { immediate: true }
  );
  function unsubscribe() {
    if (stopped) return;
    stopped = true;
    stopWatch();
    current.value?.unsubscribe();
    current.value = undefined;
  }
  onScopeDispose(unsubscribe);
  return {
    entities: computed(() => current.value?.entities.value ?? []),
    ready: computed(() => current.value?.ready.value ?? false),
    error: computed(() => current.value?.error.value),
    resyncs: computed(() => current.value?.resyncs.value ?? 0),
    unsubscribe,
  };
}

/** The signed-in user, kept up to date; `undefined` for guests and until loaded. */
export function useLiveUser() {
  const store = useLiveSyncStore();
  return computed(() => store.user.entities[0]);
}

/** The workspaces the signed-in user is a member of, kept up to date. */
export function useLiveWorkspaces() {
  const store = useLiveSyncStore();
  return computed(() => store.workspaces.entities);
}
