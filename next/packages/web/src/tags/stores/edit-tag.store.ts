import { defineStore } from 'pinia';
import {
  TagModel,
  UpdateTagModel,
  CreateTagModel,
  useProfileTagsClient,
} from '@lyvely/legacy-interface';
import { computed } from 'vue';
import { useUpsertModel, useArchiveModel } from '../../common';
import { useWorkspaceStore } from '../../workspaces/stores/workspace.store';
import type { Tag } from '../../workspaces/workspace.types';

/** Until tags are edited through v2 directly, the v1 client's models become v2 tags. */
const toTag = ({ id, name, color, description, archived }: TagModel): Tag => ({
  id,
  name,
  color,
  description: description ?? null,
  archived: !!archived,
});

export const useEditTagStore = defineStore('tagEdit', () => {
  const editState = useUpsertModel<TagModel, CreateTagModel, UpdateTagModel>({
    client: useProfileTagsClient(),
    onSubmitSuccess: (tag?: TagModel) => {
      if (tag) {
        useWorkspaceStore().updateTags([toTag(tag)]);
      }
    },
  });

  const modalTitle = computed(() =>
    editState.isCreate.value ? 'tags.create.title' : 'tags.edit.title'
  );

  const archiveState = useArchiveModel<Tag>({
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
