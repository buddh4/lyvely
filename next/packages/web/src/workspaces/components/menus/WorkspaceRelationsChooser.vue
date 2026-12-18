<script lang="ts" setup>
import { useMyWorkspacesStore } from '../../stores/my-workspaces.store';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { useCreateWorkspaceStore } from '../../stores/create-workspace.store';
import { t } from '../../../i18n';
import type { Workspace } from '../../workspace.types';
import WorkspaceRelationsChooserList from './WorkspaceRelationsChooserList.vue';

const myWorkspacesStore = useMyWorkspacesStore();
const { statusError, workspaces: allWorkspaces } = storeToRefs(myWorkspacesStore);
await myWorkspacesStore.getWorkspaces();

const filterArchived = ref(false);
const searchInput = ref<HTMLInputElement>();
const search = ref('');

function filterWorkspace(workspace: Workspace) {
  if (filterArchived.value !== workspace.archived) return false;
  if (search.value?.length) {
    const searchValue = search.value.toLowerCase();
    return (
      workspace.name.toLowerCase().includes(searchValue) ||
      !!workspace.description?.toLowerCase().includes(searchValue)
    );
  }
  return true;
}

const workspaces = computed(() => allWorkspaces.value.filter(filterWorkspace));

const { show: showCreateWorkspace } = storeToRefs(useCreateWorkspaceStore());
</script>
<template>
  <ul v-if="statusError" data-id="workspace-relations" class="w-64 divide-y divide-divide md:w-96">
    <li class="px-4 py-3">
      <ly-alert type="danger" :text="statusError" />
    </li>
  </ul>
  <ul v-else data-id="workspace-relations" class="w-80 divide-y divide-divide md:w-96">
    <li class="prev-close px-4 pb-1">
      <div class="flex">
        <div>
          <ly-button @click="searchInput?.focus()">
            <ly-icon name="search" />
          </ly-button>
          <input
            ref="searchInput"
            v-model="search"
            type="text"
            class="plain focus-hidden border-none p-0 outline-0 ring-0 focus:ring-0 focus:ring-offset-0" />
        </div>
        <ly-button
          class="ml-auto"
          :title="t('workspaces.titles.show-archived')"
          :class="{ 'outline outline-gray-100': filterArchived }"
          @click="filterArchived = !filterArchived">
          <ly-icon name="archive" class="w-3.5" />
        </ly-button>
      </div>
    </li>
    <li class="px-4 py-3">
      <div class="flex items-center">
        <span class="text-sm font-bold">
          {{ t('workspaces.labels.workspaces') }}
        </span>
        <ly-add-button
          :title="t('workspaces.titles.add-workspace')"
          data-id="btn-create-workspace"
          class="ml-auto"
          @click="showCreateWorkspace = true" />
      </div>
    </li>
    <workspace-relations-chooser-list :relations="workspaces" />
  </ul>
</template>

<style scoped></style>
