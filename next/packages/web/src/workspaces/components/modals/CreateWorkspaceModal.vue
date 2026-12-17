<script lang="ts" setup>
import { useCreateWorkspaceStore } from '../../stores/create-workspace.store';
import { storeToRefs } from 'pinia';
import { workspacePath } from '../../routes/workspace-route.helper';
import { isTouchScreen } from '@lyvely/ui';

const createWorkspaceStore = useCreateWorkspaceStore();
const { show, model, validator, canCreateGroup, canCreateOrganization } = storeToRefs(createWorkspaceStore);
const { reset, submit, status } = createWorkspaceStore;

const createWorkspace = () =>
  submit().then((workspace) => {
    // TODO: We do a full refresh in order to reconnect to live, move to router after the live handling is fixed
    document.location = workspacePath(undefined, workspace.handle);
  });
</script>

<template>
  <ly-modal
    v-model="show"
    title="workspaces.create.title"
    :is-loading="status.isStatusLoading()"
    @cancel="reset"
    @close="reset"
    @submit="createWorkspace">
    <ly-form-model
      id="create-workspace"
      v-model="model"
      label-key="workspaces.create.properties"
      :validator="validator"
      :status="status">
      <ly-text-field property="name" :required="true" :autofocus="!isTouchScreen()" />
      <ly-textarea property="description" />
      <ly-radio property="type" label="workspaces.create.properties.user" value="user" />
      <ly-radio v-if="canCreateGroup" property="type" label="workspaces.create.properties.group" value="group" />
      <ly-radio
        v-if="canCreateOrganization"
        property="type"
        label="workspaces.create.properties.organization"
        value="organization" />
    </ly-form-model>
  </ly-modal>
</template>

<style scoped></style>
