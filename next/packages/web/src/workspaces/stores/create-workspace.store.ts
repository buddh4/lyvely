import { defineStore } from 'pinia';
import { ref } from 'vue';
import { ProfileRelationInfo, ProfileType, useProfilesClient } from '@lyvely/legacy-interface';
import { z } from 'zod';
import { useWorkspaceRelationInfosStore } from './workspace-relation-infos.store';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';

// Only the name reaches the server so far; it has no description, usage or organizations yet.
const CreateWorkspaceForm = z.object({ name: z.string().trim().min(1).max(100) });

const emptyWorkspace = () => ({
  name: '',
  description: '',
  usage: [] as string[],
  type: ProfileType.Group,
});

export const useCreateWorkspaceStore = defineStore('create-workspace', () => {
  const show = ref(false);
  const isOrganization = ref(false);
  const model = ref(emptyWorkspace());
  const validator = ref(createI18nValidator(CreateWorkspaceForm, model.value));
  const error = ref('');
  const workspacesClient = useProfilesClient();
  const status = useStatus();

  function reset() {
    model.value = emptyWorkspace();
    validator.value.setModel(model.value);
    isOrganization.value = false;
  }

  async function submit(oid?: string) {
    if (await validator.value.validate()) {
      const relation = await loadingStatus(
        workspacesClient.create({ name: model.value.name, oid } as any),
        status,
        validator.value as any
      );
      useWorkspaceRelationInfosStore().addRelation(new ProfileRelationInfo(relation));
      show.value = false;
      reset();
      return relation;
    }
    return Promise.reject();
  }

  return {
    show,
    model,
    validator,
    submit,
    error,
    reset,
    status,
    isOrganization,
  };
});
