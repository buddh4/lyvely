import { defineStore } from 'pinia';
import { TagModel, UpdateTagModel, CreateTagModel, useProfileTagsClient } from '@lyvely/legacy-interface';
import { computed } from 'vue';
import { useUpsertModel, useArchiveModel } from '../../common';
import { useWorkspaceStore } from '../../workspaces/stores/workspace.store';

export const useEditTagStore = defineStore('tagEdit', () => {
  const editState = useUpsertModel<TagModel, CreateTagModel, UpdateTagModel>({
    client: useProfileTagsClient(),
    onSubmitSuccess: (tag?: TagModel) => {
      if (tag) {
        useWorkspaceStore().updateTags([tag]);
      }
    },
  });

  const modalTitle = computed(() =>
    editState.isCreate.value ? 'tags.create.title' : 'tags.edit.title'
  );

  const archiveState = useArchiveModel<TagModel>({
    client: useProfileTagsClient(),
    onSubmitSuccess: (tag) => {
      useWorkspaceStore().updateTags([tag]);
    },
  });

  return {
    modalTitle,
    ...archiveState,
    ...editState,
  };
});
