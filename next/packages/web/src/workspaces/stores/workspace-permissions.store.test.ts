import { createPinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { useWorkspacePermissionsStore } from './workspace-permissions.store';

const row = { id: 'tags.manage', role: 'admin', groupIds: [] as string[] };
const api = {
  settings: vi.fn(async () => ({ permissions: [{ ...row }] })),
  setPermissionGroups: vi.fn(async () => {}),
  setPermission: vi.fn(async () => {}),
};
const showUnknownError = vi.fn();
vi.mock('../../core', () => ({
  v2: () => ({ core: { workspaces: api } }),
  useGlobalDialogStore: () => ({ showUnknownError }),
}));
vi.mock('./workspace.store', () => ({
  useWorkspaceStore: () => ({ workspace: { id: 'team' }, hasPermission: () => true }),
}));

async function setup() {
  const store = useWorkspacePermissionsStore(createPinia());
  await store.load();
  vi.clearAllMocks();
  return { store, permission: store.permissions[0]! };
}

it('serializes rapid grants and defers live reloads until the last write', async () => {
  const { store, permission } = await setup();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  api.setPermissionGroups.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const a = store.toggleGroup(permission, 'a');
  const b = store.toggleGroup(permission, 'b');
  await Promise.resolve();
  expect(permission.groupIds).toEqual(['a', 'b']);
  expect(api.setPermissionGroups).toHaveBeenCalledTimes(1);

  first.resolve();
  await a;
  await store.load();
  expect(api.settings).not.toHaveBeenCalled();
  expect(store.permissions[0]).toBe(permission);
  const c = store.toggleGroup(permission, 'c');
  api.settings.mockResolvedValueOnce({ permissions: [{ ...row, groupIds: ['a', 'b', 'c'] }] });
  second.resolve();
  await Promise.all([b, c]);
  expect(api.setPermissionGroups).toHaveBeenLastCalledWith({
    wid: 'team',
    permission: row.id,
    groupIds: ['a', 'b', 'c'],
  });
  expect(api.settings).toHaveBeenCalledTimes(1);
  expect(store.permissions[0]?.groupIds).toEqual(['a', 'b', 'c']);
});

it('rebases a queued grant on server state after a failed write', async () => {
  const { store, permission } = await setup();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    api.setPermissionGroups.mockRejectedValueOnce(new Error('failed'));
    api.settings
      .mockResolvedValueOnce({ permissions: [{ ...row, groupIds: ['other'] }] })
      .mockResolvedValueOnce({ permissions: [{ ...row, groupIds: ['other', 'b'] }] });
    await Promise.all([store.toggleGroup(permission, 'a'), store.toggleGroup(permission, 'b')]);
    expect(showUnknownError).toHaveBeenCalledOnce();
    expect(api.setPermissionGroups).toHaveBeenLastCalledWith({
      wid: 'team',
      permission: row.id,
      groupIds: ['other', 'b'],
    });
    expect(store.permissions[0]?.groupIds).toEqual(['other', 'b']);
  } finally {
    log.mockRestore();
  }
});

it('ignores a stale settings response even after queued role changes finish', async () => {
  const { store, permission } = await setup();
  const stale = Promise.withResolvers<Awaited<ReturnType<typeof api.settings>>>();
  api.settings.mockReturnValueOnce(stale.promise);
  const loading = store.load();
  api.settings.mockResolvedValueOnce({ permissions: [{ ...row, role: 'owner' }] });
  const first = Promise.withResolvers<void>();
  api.setPermission.mockReturnValueOnce(first.promise);
  const a = store.setRole(permission, 'member');
  const b = store.setRole(permission, 'owner');
  await Promise.resolve();
  expect(api.setPermission).toHaveBeenCalledTimes(1);
  first.resolve();
  await Promise.all([a, b]);
  expect(api.settings).toHaveBeenCalledTimes(2);
  stale.resolve({ permissions: [{ ...row }] });
  await loading;
  expect(store.permissions[0]?.role).toBe('owner');
});
