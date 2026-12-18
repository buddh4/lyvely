<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { OrganizationCreateWorkspacePermission } from '@lyvely/core/shared';
import { v2 } from '../../core';
import { t } from '../../i18n';
import { useCreateWorkspaceStore, useWorkspaceStore } from '../stores';
import { workspacePath } from '../routes/workspace-route.helper';
import type { Workspace } from '../workspace.types';

const workspaceStore = useWorkspaceStore();
const { workspace: organization } = storeToRefs(workspaceStore);
const workspaces = ref<Workspace[]>([]);

// A workspace's organization is chosen when it is created and never changes, so workspaces are only created here.
const canCreate = computed(() =>
  workspaceStore.hasPermission(OrganizationCreateWorkspacePermission)
);
const create = () =>
  useCreateWorkspaceStore().open({ id: organization.value!.id, name: organization.value!.name });

async function load() {
  workspaces.value = await v2().core.organizations.workspaces({ oid: organization.value!.id });
}

onMounted(load);
</script>

<template>
  <ly-content-root>
    <ly-list-page v-if="organization" title="workspaces.organization.title" icon="users">
      <template v-if="canCreate" #header-right>
        <ly-button
          data-id="btn-create-organization-workspace"
          class="secondary outlined mr-0.5 inline-flex items-center px-1 py-0 text-xs"
          :aria-label="t('workspaces.organization.create')"
          @click="create">
          <ly-icon name="plus" class="w-5" />
        </ly-button>
      </template>
      <div
        v-for="workspace in workspaces"
        :key="workspace.id"
        data-id="organization-workspace"
        class="flex items-center gap-2 border-divide bg-main px-3 py-4">
        <a :href="workspacePath(undefined, workspace.handle)">{{ workspace.name }}</a>
      </div>
      <div v-if="!workspaces.length" class="px-3 py-4">
        <ly-dimmed text="workspaces.organization.empty" />
      </div>
    </ly-list-page>
  </ly-content-root>
</template>
