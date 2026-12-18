import { createPinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { useWorkspaceFeatureStore } from './workspace-feature.store';
import { useWorkspacePermissionsStore } from './workspace-permissions.store';

const settings = vi.fn(async () => ({ features: [], permissions: [] }));
const permissions = new Set<string>();

vi.mock('../../core', () => ({ v2: () => ({ core: { workspaces: { settings } } }) }));
vi.mock('./workspace.store', () => ({
  useWorkspaceStore: () => ({
    workspace: { id: 'team' },
    hasPermission: ({ id }: { id: string }) => permissions.has(id),
  }),
}));

it.each([useWorkspaceFeatureStore, useWorkspacePermissionsStore])(
  'skips settings reloads after management access is revoked in %s',
  async (useStore) => {
    settings.mockClear();
    const store = useStore(createPinia());
    permissions.add(WorkspaceSettingsManagePermission.id);
    await store.load();
    expect(settings).toHaveBeenCalledWith({ wid: 'team' });

    permissions.clear();
    await store.load();
    expect(settings).toHaveBeenCalledTimes(1);
  }
);
