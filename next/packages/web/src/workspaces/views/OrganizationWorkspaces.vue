<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { v2 } from '../../core';
import { useFlashStore } from '../../ui';
import { t } from '../../i18n';
import { useMyWorkspacesStore, useWorkspaceStore } from '../stores';
import { workspacePath } from '../routes/workspace-route.helper';
import type { Workspace } from '../workspace.types';

const workspaceStore = useWorkspaceStore();
const { workspace: organization } = storeToRefs(workspaceStore);
const myWorkspacesStore = useMyWorkspacesStore();
const workspaces = ref<Workspace[]>([]);
const selected = ref('');

const canRemove = computed(() => workspaceStore.hasPermission(WorkspaceSettingsManagePermission));

/** Workspaces of the user that they manage and that belong to no organization yet. */
const addable = computed(() =>
  myWorkspacesStore.workspaces.filter(
    (w) =>
      w.type !== 'organization' &&
      !w.organizationId &&
      w.permissions.includes(WorkspaceSettingsManagePermission.id)
  )
);

async function load() {
  workspaces.value = await v2().core.organizations.workspaces({ oid: organization.value!.id });
}

async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch {
    useFlashStore().addUnknownErrorFlash();
  }
  await Promise.all([load(), myWorkspacesStore.getWorkspaces(true)]);
}

const add = () =>
  run(async () => {
    await v2().core.organizations.addWorkspace({ oid: organization.value!.id, wid: selected.value });
    selected.value = '';
  });
const remove = (workspace: Workspace) => run(() => v2().core.organizations.removeWorkspace({ wid: workspace.id }));

onMounted(() => Promise.all([load(), myWorkspacesStore.getWorkspaces()]));
</script>

<template>
  <ly-content-root>
    <ly-list-page v-if="organization" title="workspaces.organization.title" icon="users">
      <div
        v-for="workspace in workspaces"
        :key="workspace.id"
        data-id="organization-workspace"
        class="flex items-center gap-2 border-divide bg-main px-3 py-4">
        <a :href="workspacePath(undefined, workspace.handle)">{{ workspace.name }}</a>
        <ly-confirm-button
          v-if="canRemove"
          class="danger ml-auto text-xs"
          :title="t('workspaces.organization.remove.title')"
          :options="{ text: () => t('workspaces.organization.remove.confirm', { name: workspace.name }) }"
          @click="remove(workspace)">
          <ly-icon name="delete" class="w-4" />
        </ly-confirm-button>
      </div>
      <div v-if="!workspaces.length" class="px-3 py-4">
        <ly-dimmed text="workspaces.organization.empty" />
      </div>

      <div v-if="addable.length" class="flex items-center gap-2 border-divide bg-main px-3 py-4">
        <select
          v-model="selected"
          data-id="organization-add-select"
          class="rounded border border-divide bg-main px-2 py-1 text-sm"
          :aria-label="t('workspaces.organization.add.label')">
          <option value="">{{ t('workspaces.organization.add.placeholder') }}</option>
          <option v-for="workspace in addable" :key="workspace.id" :value="workspace.id">{{ workspace.name }}</option>
        </select>
        <ly-button class="primary text-xs" :disabled="!selected" text="workspaces.organization.add.label" @click="add" />
      </div>
    </ly-list-page>
  </ly-content-root>
</template>
