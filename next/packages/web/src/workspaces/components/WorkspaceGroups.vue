<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { WorkspaceMembersManagePermission } from '@lyvely/core/shared';
import { v2 } from '../../core';
import { useFlashStore } from '../../ui';
import { t } from '../../i18n';
import { toUserInfo, useWorkspaceStore } from '../stores/workspace.store';

type MemberGroup = Awaited<ReturnType<ReturnType<typeof v2>['core']['groups']['list']>>[number];

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
const groups = ref<MemberGroup[]>([]);

const canManage = computed(() => workspaceStore.hasPermission(WorkspaceMembersManagePermission));
const members = computed(() => workspace.value?.members ?? []);
const memberName = (uid: string) => members.value.find((member) => member.uid === uid)?.displayName ?? uid;
const memberOptions = computed(() =>
  members.value.map((member) => ({ key: member.uid, label: member.displayName, avatar: toUserInfo(member) }))
);

// The group being created (`id` undefined) or edited in the modal.
const showModal = ref(false);
const editing = ref<{ id?: string; name: string; uids: string[] }>({ name: '', uids: [] });

const wid = () => workspace.value!.id;

async function load() {
  groups.value = await v2().core.groups.list({ wid: wid() });
}

function openModal(group?: MemberGroup) {
  editing.value = group ? { id: group.id, name: group.name, uids: [...group.uids] } : { name: '', uids: [] };
  showModal.value = true;
}

async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch {
    useFlashStore().addUnknownErrorFlash();
  }
  await load();
}

function save() {
  const { id, uids } = editing.value;
  const name = editing.value.name.trim();
  if (!name) return;
  showModal.value = false;
  return run(() =>
    id ? v2().core.groups.update({ wid: wid(), id, name, uids }) : v2().core.groups.create({ wid: wid(), name, uids })
  );
}

const remove = (group: MemberGroup) => run(() => v2().core.groups.delete({ wid: wid(), id: group.id }));

onMounted(load);
</script>

<template>
  <ly-list-page v-if="workspace && (groups.length || canManage)" title="workspaces.groups.title">
    <template v-if="canManage" #header-right>
      <ly-button
        data-id="btn-create-group"
        class="secondary outlined mr-0.5 inline-flex items-center px-1 py-0 text-xs"
        :aria-label="t('workspaces.groups.create')"
        @click="openModal()">
        <ly-icon name="plus" class="w-5" />
      </ly-button>
    </template>

    <table v-if="groups.length" class="w-full border-collapse bg-main text-sm">
      <thead>
        <tr>
          <th class="border-b border-divide p-3 text-left">{{ t('workspaces.groups.name') }}</th>
          <th class="border-b border-divide p-3 text-left">{{ t('workspaces.groups.members') }}</th>
          <th v-if="canManage" class="border-b border-divide p-3"></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="group in groups" :key="group.id" data-id="member-group">
          <td class="border-b border-divide p-3 font-bold">{{ group.name }}</td>
          <td class="border-b border-divide p-3">
            <template v-if="group.uids.length">{{ group.uids.map(memberName).join(', ') }}</template>
            <ly-dimmed v-else class="text-xs" text="workspaces.groups.empty" />
          </td>
          <td v-if="canManage" class="border-b border-divide p-3">
            <div class="flex justify-end gap-1">
              <ly-button
                data-id="btn-edit-group"
                class="secondary outlined text-xs"
                :aria-label="t('workspaces.groups.edit')"
                @click="openModal(group)">
                <ly-icon name="edit" class="w-3.5" />
              </ly-button>
              <ly-confirm-button
                data-id="btn-delete-group"
                class="danger text-xs"
                :title="t('workspaces.groups.delete.title')"
                :options="{ text: () => t('workspaces.groups.delete.confirm', { name: group.name }) }"
                @click="remove(group)">
                <ly-icon name="delete" class="w-3.5" />
              </ly-confirm-button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-else class="border-divide bg-main px-3 py-4">
      <ly-dimmed class="text-xs" text="workspaces.groups.none" />
    </div>
  </ly-list-page>

  <ly-modal
    v-model="showModal"
    :title="editing.id ? 'workspaces.groups.edit' : 'workspaces.groups.create'"
    @submit="save">
    <ly-text-field
      v-model="editing.name"
      data-id="group-name"
      class="mb-3"
      label="workspaces.groups.name"
      :autofocus="true" />
    <ly-picker v-model="editing.uids" label="workspaces.groups.members" :provider="memberOptions" />
  </ly-modal>
</template>
