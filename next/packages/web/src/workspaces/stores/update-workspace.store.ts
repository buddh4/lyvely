import { defineStore, storeToRefs } from 'pinia';
import {
  CreateProfileModel,
  ProfileRelationInfo,
  ProfileWithRelationsModel,
  UpdateProfileModel,
  useProfilesClient,
} from '@lyvely/legacy-interface';
import { useUpsertModel } from '../../common';
import { useWorkspaceStore } from './workspace.store';
import { useFlashStore } from '../../ui';
import { useWorkspaceRelationInfosStore } from './workspace-relation-infos.store';

export const useUpdateWorkspaceStore = defineStore('update-workspace', () => {
  const client = useProfilesClient();
  const workspaceStore = useWorkspaceStore();
  const { workspace } = storeToRefs(workspaceStore);

  const editStore = useUpsertModel<
    ProfileWithRelationsModel,
    CreateProfileModel,
    UpdateProfileModel
  >({
    resetOnSuccess: false,
    client,
    onSubmitSuccess: (workspace?: ProfileWithRelationsModel) => {
      if (workspace) {
        useWorkspaceStore().workspace = workspace;
      }
      useFlashStore().addSavedFlash();
    },
  });

  const archive = async () => {
    try {
      if (!workspace.value) return;
      await client.archive();
      workspace.value!.archived = true;
      useWorkspaceRelationInfosStore().updateRelation(
        workspace.value.id,
        (relation: ProfileRelationInfo) => {
          relation.archived = true;
        }
      );
    } catch (e) {
      useFlashStore().addUnknownErrorFlash();
    }
  };

  const restore = async () => {
    try {
      if (!workspace.value) return;
      await client.restore();
      workspace.value!.archived = false;
      useWorkspaceRelationInfosStore().updateRelation(
        workspace.value.id,
        (relation: ProfileRelationInfo) => {
          relation.archived = false;
        }
      );
    } catch (e) {
      useFlashStore().addUnknownErrorFlash();
    }
  };

  return {
    archive,
    restore,
    ...editStore,
  };
});
