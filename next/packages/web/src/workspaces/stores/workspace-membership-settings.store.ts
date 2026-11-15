import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { z } from 'zod';
import { loadingStatus, useStatus, v2 } from '../../core';
import { createI18nValidator } from '../../i18n';
import { useWorkspaceStore } from './workspace.store';
import { useFlashStore } from '../../ui';
import { useMyWorkspacesStore } from './my-workspaces.store';
import { useAuthStore } from '../../auth';

const MembershipForm = z.object({
  displayName: z.string().trim().max(100),
  description: z.string().trim().max(500),
});

/** How the signed-in member appears in the active workspace, and leaving it. */
export const useUpdateWorkspaceMembershipSettingsStore = defineStore('update-workspace-membership-settings', () => {
  const status = useStatus();
  const workspaceStore = useWorkspaceStore();
  const router = useRouter();
  const model = ref({ displayName: '', description: '' });
  const validator = ref(createI18nValidator(MembershipForm, model.value, { labelKey: 'workspaces.settings.membership' }));

  /** Fills the form from the membership. */
  function setModel(displayName: string, description: string | null) {
    model.value = { displayName, description: description ?? '' };
    validator.value.setModel(model.value);
    status.resetStatus();
  }

  async function update() {
    const wid = workspaceStore.workspace?.id;
    if (!wid || !(await validator.value.validate())) return;
    const { displayName, description } = model.value;
    // The account's own name is the fallback, so it isn't stored and later renames of the account still show.
    const name = displayName && displayName !== useAuthStore().user?.displayName ? displayName : null;
    await loadingStatus(
      v2().core.workspaces.updateMembership({ wid, displayName: name, description: description || null }),
      status,
      validator.value
    );
    await workspaceStore.reloadMembers();
    useFlashStore().addSavedFlash();
  }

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

  return {
    status,
    model,
    validator,
    setModel,
    update,
    revoke,
  };
});
