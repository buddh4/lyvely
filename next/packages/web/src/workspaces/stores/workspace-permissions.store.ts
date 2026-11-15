import { defineStore } from 'pinia';
import { ref, toRaw } from 'vue';
import type { WorkspaceRole } from '@lyvely/core/shared';
import { getGrantedPermissions } from '@lyvely/legacy-interface';
import { v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';
import { useGlobalDialogStore } from '../../core';

type WorkspaceSettings = Awaited<ReturnType<ReturnType<typeof v2>['core']['workspaces']['settings']>>;
export type PermissionSetting = WorkspaceSettings['permissions'][number];

export const useWorkspacePermissionsStore = defineStore('workspace-permissions-store', () => {
  const permissions = ref<PermissionSetting[]>([]);

  function isGranted(permissionId: string) {
    const { workspace } = useWorkspaceStore();
    return !!workspace && !!getGrantedPermissions(toRaw(workspace))?.includes(permissionId);
  }

  async function load() {
    const settings = await v2().core.workspaces.settings({ wid: useWorkspaceStore().workspace!.id });
    permissions.value = settings.permissions.sort((a, b) => (a.moduleId > b.moduleId ? 1 : -1));
  }

  async function setRole(permission: PermissionSetting, role: WorkspaceRole) {
    const wid = useWorkspaceStore().workspace!.id;
    try {
      await v2().core.workspaces.setPermission({ wid, permission: permission.id, role });
      permission.role = role;
    } catch (e) {
      console.error(e);
      useGlobalDialogStore().showUnknownError();
    }
  }

  return { permissions, isGranted, load, setRole };
});
