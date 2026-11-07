import { defineStore } from 'pinia';
import { loadingStatus, useStatus } from '../../core';
import { I18nModelValidator } from '../../i18n';
import { ref } from 'vue';
import {
  UpdateProfileMembershipSettings,
  useProfileMembershipClient,
  verifyProfileVisibilityLevel,
} from '@lyvely/legacy-interface';
import { useWorkspaceStore } from './workspace.store';
import { useFlashStore } from '../../ui';
import { useAuthStore } from '../../auth';
import { useRouter } from 'vue-router';
import { useWorkspaceRelationInfosStore } from './workspace-relation-infos.store';

export const useUpdateWorkspaceMembershipSettingsStore = defineStore(
  'update-workspace-membership-settings',
  () => {
    const status = useStatus();
    const workspaceStore = useWorkspaceStore();
    const membership = workspaceStore.workspace!.getMembership();
    const client = useProfileMembershipClient();
    const router = useRouter();
    const model = ref(
      new UpdateProfileMembershipSettings({
        displayName: membership?.userInfo.displayName || '',
        description: membership?.userInfo.description || '',
      })
    );

    const validator = new I18nModelValidator(model.value);

    async function update() {
      await loadingStatus(() => client.update(model.value), status, validator);

      const userInfo = await workspaceStore.getUserInfo(useAuthStore().user!.id);
      if (userInfo && membership) {
        userInfo.description = membership.userInfo.description = model.value.description;
        userInfo.displayName = membership.userInfo.displayName =
          model.value.displayName || membership!.userInfo.displayName;
      }

      useFlashStore().addSavedFlash();
    }

    async function revoke() {
      try {
        const { id: pid } = workspaceStore.workspace!;
        const { userRelations, role } = await client.revoke();
        workspaceStore.setUserRelations(userRelations, role);

        if (!verifyProfileVisibilityLevel(role, workspaceStore.workspace!.visibility)) {
          workspaceStore.reset();
          await router.push({ path: '/' });
        } else {
          await router.push(workspaceStore.getRoute());
        }

        useWorkspaceRelationInfosStore().removeRelation(pid);
        useFlashStore().addSuccessFlash();
      } catch (e) {
        useFlashStore().addUnknownErrorFlash();
      }
    }

    return {
      status,
      model,
      validator,
      update,
      revoke,
    };
  }
);
