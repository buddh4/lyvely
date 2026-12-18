import { createPinia } from 'pinia';
import { nextTick, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import { useWorkspaceStore } from './workspace.store';

const workspace = { id: 'w', handle: 'team', name: 'Team' };
const byHandle = vi.fn(async () => workspace);
const subscribe = vi.fn(() => ({
  entities: ref<(typeof workspace)[]>([]),
  error: ref<{ code: string }>(),
  unsubscribe: vi.fn(),
}));

vi.mock('../../core', () => ({
  localStorageManager: { getStoredValue: () => ({ setValue: vi.fn(), getValue: vi.fn() }) },
  useEventBus: () => ({ emit: vi.fn() }),
  useStatus: () => ({ setStatus: vi.fn() }),
  Status: { SUCCESS: 'success' },
  loadingStatus: (request: Promise<unknown>) => request,
  v2: () => ({
    core: {
      workspaces: { byHandle, get: async () => workspace, members: async () => [] },
      tags: { list: async () => [] },
    },
  }),
}));
vi.mock('../../auth', () => ({}));
vi.mock('../../ui', () => ({}));
vi.mock('../../i18n', () => ({ useI18nStore: () => ({ locale: ref('en') }) }));
vi.mock('@lyvely/dates', () => ({ loadDateTimeLocale: vi.fn() }));
vi.mock('../../live/stores/live-sync.store', () => ({ useLiveSyncStore: () => ({ subscribe }) }));

it('resumes live updates when reopening the same workspace after losing access', async () => {
  const store = useWorkspaceStore(createPinia());
  await store.loadWorkspaceById(workspace.id);
  const first = subscribe.mock.results[0]!.value;
  first.error.value = { code: 'NOT_FOUND' };
  await nextTick();
  expect(store.accessLost).toBe('NOT_FOUND');

  store.reset();
  await nextTick();
  expect(first.unsubscribe).toHaveBeenCalledOnce();
  expect(store.accessLost).toBeUndefined();

  await store.loadWorkspace(workspace.handle);
  expect(byHandle).toHaveBeenCalledWith({ handle: workspace.handle });
  expect(subscribe).toHaveBeenCalledTimes(2);
  const second = subscribe.mock.results[1]!.value;
  second.entities.value = [{ ...workspace, name: 'Renamed' }];
  await nextTick();
  expect(store.workspace?.name).toBe('Renamed');
  expect(store.revision).toBe(1);
});
