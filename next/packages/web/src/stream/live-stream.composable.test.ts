import 'reflect-metadata';
import { effectScope, toValue, type MaybeRefOrGetter } from 'vue';
import { expect, it, vi } from 'vitest';
import { StreamDirection, type IStreamClient } from '@lyvely/legacy-interface';
import type { LiveSubscription } from '@lyvely/core/shared';
import type { LiveChangeListener } from '../live/live-sync';
import { useLiveStream } from './live-stream.composable';

interface Entry {
  id: string;
  sort: number;
  hidden?: boolean;
}

const live = vi.hoisted(() => ({
  subscription: undefined as unknown as MaybeRefOrGetter<LiveSubscription>,
  listener: undefined as unknown as LiveChangeListener,
}));
// The core and UI barrels need a browser; the stream only uses status and scroll helpers from them.
vi.mock('../core', () => import('../core/store/store-status.plugin'));
vi.mock('@lyvely/ui', () => ({
  hasOverflow: () => true,
  isScrolledToBottom: () => false,
  isScrolledToTop: () => false,
  scrollToBottom: () => undefined,
  scrollToTop: () => undefined,
}));
vi.mock('../live/composables/use-live-entities', () => ({
  useLiveEntities: (
    subscription: MaybeRefOrGetter<LiveSubscription>,
    listener: LiveChangeListener
  ) => {
    live.subscription = subscription;
    live.listener = listener;
  },
}));

const filter = {
  reset() {},
  apply: (items: Entry[]) => items,
  test: (entry: Entry) => !entry.hidden,
};

/** A BBT stream over pages of `rows`, newest first; each load resolves when `release` is called. */
function setup(rows: () => Entry[], { pageSize = 3 } = {}) {
  const loads: Array<() => void> = [];
  const client = {
    loadTail: vi.fn(async (state: { offset?: number }) => {
      await new Promise<void>((resolve) => loads.push(resolve));
      const offset = state.offset ?? 0;
      const page = rows().slice(offset, offset + pageSize);
      return {
        models: page,
        state: { offset: offset + page.length, isEnd: offset + page.length >= rows().length },
      };
    }),
    loadHead: vi.fn(),
    loadEntry: vi.fn(),
  } as unknown as IStreamClient<Entry, any, any, any>;
  const scope = effectScope();
  const stream = scope.run(() =>
    useLiveStream<Entry, any, 'content'>(
      {
        direction: StreamDirection.BBT,
        batchSize: pageSize,
        filter: { value: filter } as any,
        sortKey: (entry) => entry.sort,
      },
      client,
      {
        subscription: {
          entity: 'content',
          scope: 'workspace',
          params: { wid: 'w' },
          snapshot: true,
        },
        fromLive: (model) => ({ ...model }) as never,
      }
    )
  )!;
  const release = async () => {
    await vi.waitFor(() => expect(loads.length).toBeGreaterThan(0));
    loads.shift()!();
  };
  return { stream, client, release, scope };
}

const ids = (stream: { models: { value: Entry[] } }) =>
  stream.models.value.map((entry) => entry.id);
const upsert = (model: Entry) => live.listener({ type: 'upsert', model: model as never });

it('subscribes without a snapshot', () => {
  setup(() => []);
  expect(toValue(live.subscription)).toMatchObject({ entity: 'content', snapshot: false });
});

it('places upserts by sort key, drops those beyond the loaded tail and applies removes', async () => {
  const rows = [
    { id: 'e', sort: 5 },
    { id: 'c', sort: 3 },
    { id: 'b', sort: 2 },
    { id: 'a', sort: 1 },
  ];
  const { stream, release } = setup(() => rows);
  const init = stream.init();
  await release();
  await init;
  // BBT: oldest first, the head is last.
  expect(ids(stream)).toEqual(['b', 'c', 'e']);

  upsert({ id: 'f', sort: 6 });
  await vi.waitFor(() => expect(ids(stream)).toEqual(['b', 'c', 'e', 'f']));
  upsert({ id: 'd', sort: 4 });
  expect(ids(stream)).toEqual(['b', 'c', 'd', 'e', 'f']);
  // Bumped to the head.
  upsert({ id: 'b', sort: 7 });
  await vi.waitFor(() => expect(ids(stream)).toEqual(['c', 'd', 'e', 'f', 'b']));
  // Same position: replaced in place.
  const edited = { id: 'd', sort: 4 };
  upsert(edited);
  expect(stream.models.value[1]).toEqual(edited);
  // Older than every loaded entry: the next page brings it.
  upsert({ id: 'z', sort: 0 });
  expect(ids(stream)).not.toContain('z');
  // The stream's filter rejects it now.
  upsert({ id: 'e', sort: 5, hidden: true });
  expect(ids(stream)).toEqual(['c', 'd', 'f', 'b']);
  live.listener({ type: 'remove', id: 'c' });
  expect(ids(stream)).toEqual(['d', 'f', 'b']);
});

it('reloads for changes before initialization, during a reload and on resync', async () => {
  let rows = [{ id: 'a', sort: 1 }];
  const { stream, client, release } = setup(() => rows);
  const init = stream.init();
  // During the initial load: reloaded afterwards, not applied.
  upsert({ id: 'b', sort: 2 });
  rows = [{ id: 'b', sort: 2 }, ...rows];
  await release();
  await init;
  await release();
  await vi.waitFor(() => expect(ids(stream)).toEqual(['a', 'b']));
  expect(client.loadTail).toHaveBeenCalledTimes(2);

  live.listener({ type: 'resync' });
  await vi.waitFor(() => expect(client.loadTail).toHaveBeenCalledTimes(3));
  // While that reload's request is open: it may miss the change, so it reloads once more.
  upsert({ id: 'c', sort: 3 });
  rows = [{ id: 'c', sort: 3 }, ...rows];
  await release();
  await release();
  await vi.waitFor(() => expect(ids(stream)).toEqual(['a', 'b', 'c']));
  expect(client.loadTail).toHaveBeenCalledTimes(4);
});
