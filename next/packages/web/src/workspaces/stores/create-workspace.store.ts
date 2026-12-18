import { defineStore } from 'pinia';
import { ref } from 'vue';
import { z } from 'zod';
import { CreateGroupWorkspacePermission, CreateOrganizationPermission } from '@lyvely/core/shared';
import { useMyWorkspacesStore } from './my-workspaces.store';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus, v2 } from '../../core';
import { useGlobalPermissions } from '../../common/composables/use-global-permissions.composable';

const CreateWorkspaceForm = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500),
  type: z.enum(['user', 'group', 'organization']),
});

export const useCreateWorkspaceStore = defineStore('create-workspace', () => {
  const show = ref(false);
  /** The organization the new workspace will belong to, if it is created from there. */
  const organization = ref<{ id: string; name: string }>();
  const { isAllowed: canCreateGroup } = useGlobalPermissions(CreateGroupWorkspacePermission);
  const { isAllowed: canCreateOrganization } = useGlobalPermissions(CreateOrganizationPermission);
  const emptyWorkspace = () => ({
    name: '',
    description: '',
    type: (canCreateGroup.value ? 'group' : 'user') as 'user' | 'group' | 'organization',
  });
  const model = ref(emptyWorkspace());
  const validator = ref(createI18nValidator(CreateWorkspaceForm, model.value));
  const status = useStatus();

  /** Opens the form, for a workspace of the given organization if any. */
  function open(target?: { id: string; name: string }) {
    reset();
    organization.value = target;
    show.value = true;
  }

  function reset() {
    organization.value = undefined;
    model.value = emptyWorkspace();
    validator.value.setModel(model.value);
    status.resetStatus();
  }

  async function submit() {
    if (!(await validator.value.validate())) return Promise.reject();

    const { name, description, type } = model.value;
    const workspace = await loadingStatus(
      v2().core.workspaces.create({
        name,
        description: description || undefined,
        type,
        oid: organization.value?.id,
      }),
      status,
      validator.value
    );
    useMyWorkspacesStore().put(workspace);
    show.value = false;
    reset();
    return workspace;
  }

  return {
    show,
    organization,
    open,
    model,
    validator,
    submit,
    reset,
    status,
    canCreateGroup,
    canCreateOrganization,
  };
});
