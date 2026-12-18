import { defineStore, storeToRefs } from 'pinia';
import { ref, watch } from 'vue';
import { loadingStatus, useStatus, v2 } from '../../core';
import { useAuthStore } from '../../auth';
import type { Workspace } from '../workspace.types';

/** The workspaces the signed-in user is a member of, e.g. for the workspace chooser. */
export const useMyWorkspacesStore = defineStore('my-workspaces', () => {
  const workspaces = ref<Workspace[]>([]);
  const status = useStatus();

  const reset = () => {
    workspaces.value = [];
    status.resetStatus();
  };

  async function getWorkspaces(force = false): Promise<Workspace[]> {
    if (!force && status.isStatusSuccess()) return workspaces.value;
    return loadingStatus(v2().core.workspaces.mine(), status).then(
      (result) => (workspaces.value = result)
    );
  }

  const { user } = storeToRefs(useAuthStore());
  watch(user, (newUser, oldUser) => {
    if (oldUser?.id !== newUser?.id) reset();
  });

  function remove(wid: string) {
    workspaces.value = workspaces.value.filter((w) => w.id !== wid);
  }

  /** Adds a new workspace or applies changes of a known one. */
  function put(workspace: Workspace) {
    const index = workspaces.value.findIndex((w) => w.id === workspace.id);
    if (index >= 0) workspaces.value[index] = workspace;
    else workspaces.value.push(workspace);
  }

  return {
    ...status,
    workspaces,
    getWorkspaces,
    put,
    remove,
  };
});
