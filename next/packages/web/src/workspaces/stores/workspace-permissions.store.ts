import { defineStore } from 'pinia';
import { ref } from 'vue';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { useGlobalDialogStore, v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';

type WorkspaceSettings = Awaited<
  ReturnType<ReturnType<typeof v2>['core']['workspaces']['settings']>
>;
export type PermissionSetting = WorkspaceSettings['permissions'][number];

export const useWorkspacePermissionsStore = defineStore('workspace-permissions-store', () => {
  const permissions = ref<PermissionSetting[]>([]);

  function isGranted(permissionId: string) {
    return useWorkspaceStore().hasPermission(permissionId);
  }

  // The settings RPC returns all rows. Keep live reloads from replacing any optimistic edits.
  const pending = new Map<string, { wid: string; tail: Promise<void> }>();
  // A failed row can still be visible while its recovery reload is in flight.
  const unconfirmed = new WeakSet<PermissionSetting>();
  let loadVersion = 0;
  let reloadAfterWrites: string | undefined;

  function hasPendingWrites(wid: string) {
    return [...pending.values()].some((queue) => queue.wid === wid);
  }

  async function load() {
    const workspaceStore = useWorkspaceStore();
    if (!workspaceStore.hasPermission(WorkspaceSettingsManagePermission)) return;
    const wid = workspaceStore.workspace!.id;
    const version = ++loadVersion;
    reloadAfterWrites = wid;
    if (hasPendingWrites(wid)) return;
    const isCurrent = () =>
      version === loadVersion &&
      workspaceStore.workspace?.id === wid &&
      workspaceStore.hasPermission(WorkspaceSettingsManagePermission);
    try {
      const settings = await v2().core.workspaces.settings({ wid });
      if (!isCurrent()) return;
      reloadAfterWrites = undefined;
      permissions.value = settings.permissions.sort((a, b) => (a.moduleId > b.moduleId ? 1 : -1));
    } catch (error) {
      if (!isCurrent()) return;
      console.error(error);
      useGlobalDialogStore().showUnknownError();
    }
  }

  type GrantEdit = { groupId: string; granted: boolean };
  type Edit = { role: PermissionSetting['role'] } | GrantEdit;

  function applyGrant(ids: string[], { groupId, granted }: GrantEdit) {
    if (ids.includes(groupId) === granted) return ids;
    return granted ? [...ids, groupId] : ids.filter((id) => id !== groupId);
  }

  async function save(permission: PermissionSetting, edit: Edit) {
    const wid = useWorkspaceStore().workspace!.id;
    const id = permission.id;
    const key = JSON.stringify([wid, id]);
    const previous = pending.get(key)?.tail ?? Promise.resolve();
    loadVersion++;

    let groupIds = permission.groupIds;
    if ('role' in edit) {
      permission.role = edit.role;
    } else {
      groupIds = applyGrant(groupIds, edit);
      permission.groupIds = groupIds;
    }

    // After a failure, apply each queued click to server state until the row is refreshed.
    const write = previous
      .then(async () => {
        const api = v2().core.workspaces;
        if ('role' in edit) {
          await api.setPermission({ wid, permission: id, role: edit.role });
        } else {
          if (unconfirmed.has(permission)) {
            const settings = await api.settings({ wid });
            const current = settings.permissions.find((row) => row.id === id);
            if (!current) return;
            groupIds = applyGrant(current.groupIds, edit);
          }
          await api.setPermissionGroups({ wid, permission: id, groupIds });
        }
      })
      .catch((error) => {
        unconfirmed.add(permission);
        if (useWorkspaceStore().workspace?.id === wid) {
          reloadAfterWrites = wid;
          console.error(error);
          useGlobalDialogStore().showUnknownError();
        }
      });
    pending.set(key, { wid, tail: write });
    await write;
    if (pending.get(key)?.tail !== write) return;
    pending.delete(key);
    if (reloadAfterWrites === wid && !hasPendingWrites(wid)) {
      if (useWorkspaceStore().workspace?.id === wid) await load();
    }
  }

  function setRole(permission: PermissionSetting, role: PermissionSetting['role']) {
    return save(permission, { role });
  }

  function toggleGroup(permission: PermissionSetting, groupId: string) {
    return save(permission, { groupId, granted: !permission.groupIds.includes(groupId) });
  }

  return { permissions, isGranted, load, setRole, toggleGroup };
});
