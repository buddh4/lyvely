import { defineStore } from 'pinia';
import { useRouter } from 'vue-router';
import { v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';
import { useFlashStore } from '../../ui';
import { useMyWorkspacesStore } from './my-workspaces.store';

export const useUpdateWorkspaceMembershipSettingsStore = defineStore(
  'update-workspace-membership-settings',
  () => {
    const workspaceStore = useWorkspaceStore();
    const router = useRouter();

    async function revoke() {
      const workspace = workspaceStore.workspace;
      if (!workspace) return;
      try {
        await v2().core.workspaces.leave({ wid: workspace.id });
        useMyWorkspacesStore().remove(workspace.id);

        // Back to the user's own workspace, as the left one may not be visible anymore.
        workspaceStore.reset();
        await router.push({ path: '/' });
        useFlashStore().addSuccessFlash();
      } catch (e) {
        useFlashStore().addUnknownErrorFlash();
      }
    }

    return { revoke };
  }
);
