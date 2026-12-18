import { defineStore } from 'pinia';
import { ref } from 'vue';
import { v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';
import { useGlobalDialogStore } from '../../core';

type WorkspaceSettings = Awaited<ReturnType<ReturnType<typeof v2>['core']['workspaces']['settings']>>;
export type PermissionSetting = WorkspaceSettings['permissions'][number];

export const useWorkspacePermissionsStore = defineStore('workspace-permissions-store', () => {
  const permissions = ref<PermissionSetting[]>([]);
  /** The member groups of the workspace, which permissions can be granted to. */
  const groups = ref<Array<{ id: string; name: string }>>([]);

  function isGranted(permissionId: string) {
    return useWorkspaceStore().hasPermission(permissionId);
  }

  async function load() {
    const wid = useWorkspaceStore().workspace!.id;
    const [settings, workspaceGroups] = await Promise.all([
      v2().core.workspaces.settings({ wid }),
      v2().core.groups.list({ wid }),
    ]);
    permissions.value = settings.permissions.sort((a, b) => (a.moduleId > b.moduleId ? 1 : -1));
    groups.value = workspaceGroups;
  }

  async function setRole(permission: PermissionSetting, role: PermissionSetting['role']) {
    const wid = useWorkspaceStore().workspace!.id;
    try {
      await v2().core.workspaces.setPermission({ wid, permission: permission.id, role });
      permission.role = role;
    } catch (e) {
      console.error(e);
      useGlobalDialogStore().showUnknownError();
    }
  }

  /** Grants or no longer grants a permission to a member group, besides its role. */
  async function toggleGroup(permission: PermissionSetting, groupId: string) {
    const wid = useWorkspaceStore().workspace!.id;
    const groupIds = permission.groupIds.includes(groupId)
      ? permission.groupIds.filter((id) => id !== groupId)
      : [...permission.groupIds, groupId];
    try {
      await v2().core.workspaces.setPermissionGroups({ wid, permission: permission.id, groupIds });
      permission.groupIds = groupIds;
    } catch (e) {
      console.error(e);
      useGlobalDialogStore().showUnknownError();
    }
  }

  return { permissions, groups, isGranted, load, setRole, toggleGroup };
});
