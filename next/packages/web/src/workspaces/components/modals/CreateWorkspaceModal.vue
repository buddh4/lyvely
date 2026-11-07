<script lang="ts" setup>
import { useCreateWorkspaceStore } from '../../stores/create-workspace.store';
import { storeToRefs } from 'pinia';
import {
  ProfileUsage,
  ProfileType,
  CreateGroupProfilePermission,
  CreateUserProfilePermission,
  CreateOrganizationProfilePermission,
} from '@lyvely/legacy-interface';
import { translate } from '../../../i18n';
import { useRouter } from 'vue-router';
import { workspaceIdPath, workspacePath } from '../../routes/workspace-route.helper';
import { useGlobalPermissions } from '../../../common/composables';
import { isTouchScreen } from '@lyvely/ui';

const props = defineProps<{
  oid?: string;
}>();

const createWorkspaceStore = useCreateWorkspaceStore();
const { show, model, validator, error, isOrganization } = storeToRefs(createWorkspaceStore);
const { reset, submit, status } = createWorkspaceStore;

//const router = useRouter();

const createProfile = () =>
  submit(props.oid).then((workspace) => {
    // TODO: We do a full refresh in order to reconnect to live, move to router after the live handling is fixed
    document.location = workspacePath(undefined, workspace.handle);
    //router.push(workspaceRoute('stream', workspace.handle));
  });

const usageOptions = [
  ProfileUsage.Business,
  ProfileUsage.Private,
  ProfileUsage.Health,
  ProfileUsage.School,
  ProfileUsage.Family,
  ProfileUsage.Improvement,
];
const usageLabel = (usage: string) => translate('workspaces.usage.' + usage.toLowerCase());

const { isAllowed: canCreateOrganization } = useGlobalPermissions(
  CreateOrganizationProfilePermission
);
const { isAllowed: canCreateGroupWorkspace } = useGlobalPermissions(CreateGroupProfilePermission);
const { isAllowed: canCreateUserWorkspace } = useGlobalPermissions(CreateUserProfilePermission);
</script>

<template>
  <ly-modal
    v-model="show"
    title="workspaces.create.title"
    :is-loading="status.isStatusLoading()"
    @cancel="reset"
    @close="reset"
    @submit="createProfile">
    <ly-form-model
      id="create-workspace"
      v-model="model"
      label-key="workspaces.create.properties"
      :validator="validator">
      <ly-text-field property="name" :required="true" :autofocus="!isTouchScreen()" />
      <ly-textarea property="description" />
      <ly-picker
        v-model="model.usage"
        label="workspaces.create.placeholders.usage"
        :provider="usageOptions"
        :labels="usageLabel" />
      <ly-radio
        v-if="!isOrganization && canCreateUserWorkspace"
        property="type"
        label="workspaces.create.properties.user"
        :value="ProfileType.User" />
      <ly-radio
        v-if="!isOrganization && canCreateGroupWorkspace"
        property="type"
        label="workspaces.create.properties.group"
        :value="ProfileType.Group" />
      <ly-radio
        v-if="isOrganization && !oid && canCreateOrganization"
        property="type"
        label="workspaces.create.properties.organization"
        :value="ProfileType.Organization" />
    </ly-form-model>
    <ly-alert type="danger" :text="error" class="mt-2" />
  </ly-modal>
</template>

<style scoped></style>
