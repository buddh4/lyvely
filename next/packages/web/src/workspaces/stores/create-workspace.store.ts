import { defineStore } from 'pinia';
import { ref } from 'vue';
import { CreateProfileModel, ProfileRelationInfo, useProfilesClient } from '@lyvely/legacy-interface';
import { useWorkspaceRelationInfosStore } from './workspace-relation-infos.store';
import { I18nModelValidator } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';
import { ModelValidator } from '@lyvely/legacy-common';

export const useCreateWorkspaceStore = defineStore('create-workspace', () => {
  const show = ref(false);
  const isOrganization = ref(false);
  const model = ref(new CreateProfileModel());
  const validator = ref(new I18nModelValidator(model.value));
  const error = ref('');
  const workspacesClient = useProfilesClient();
  const status = useStatus();

  function reset() {
    model.value = new CreateProfileModel();
    validator.value.setModel(model.value);
    isOrganization.value = false;
  }

  async function submit(oid?: string) {
    if (await validator.value.validate()) {
      const relation = await loadingStatus(
        () => workspacesClient.create({ ...model.value, oid }),
        status,
        validator.value as ModelValidator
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
