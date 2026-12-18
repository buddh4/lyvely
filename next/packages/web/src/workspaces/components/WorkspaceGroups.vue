<script lang="ts" setup>
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { getErrorReason, v2 } from '../../core';
import { useFlashStore } from '../../ui';
import { t } from '../../i18n';
import { toUserInfo, useWorkspaceStore } from '../stores/workspace.store';
import { useMemberGroups, type MemberGroup } from '../composables/use-member-groups.composable';

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
// Live, so changes by other managers show up without reloading.
const { groups } = useMemberGroups();

const canManage = computed(() => workspaceStore.hasPermission(WorkspaceSettingsManagePermission));
const members = computed(() => workspace.value?.members ?? []);
const memberName = (uid: string) =>
  members.value.find((member) => member.uid === uid)?.displayName ?? uid;
const memberOptions = computed(() =>
  members.value.map((member) => ({
    key: member.uid,
    label: member.displayName,
    avatar: toUserInfo(member),
  }))
);

// The group being created (`id` undefined) or edited in the modal.
const saving = ref(false);
const nameError = ref<string>();
const showModal = ref(false);
const editing = ref<{ id?: string; name: string; uids: string[] }>({ name: '', uids: [] });

const wid = () => workspace.value!.id;

function openModal(group?: MemberGroup) {
  nameError.value = undefined;
  editing.value = group
    ? { id: group.id, name: group.name, uids: [...group.uids] }
    : { name: '', uids: [] };
  showModal.value = true;
}

async function save() {
  if (saving.value) return;
  const draft = editing.value;
  const { id, uids } = draft;
  const name = draft.name.trim();
  if (!name || name.length > 50) {
    nameError.value = 'workspaces.groups.invalid_name';
    return;
  }

  saving.value = true;
  nameError.value = undefined;
  try {
    const groupsApi = v2().core.groups;
    if (id) {
      await groupsApi.update({ wid: wid(), id, name, uids });
    } else {
      await groupsApi.create({ wid: wid(), name, uids });
    }
    if (editing.value === draft) {
      showModal.value = false;
    }
  } catch (error) {
    if (editing.value === draft && getErrorReason(error) === 'name_taken') {
      nameError.value = 'workspaces.groups.name_taken';
    } else {
      useFlashStore().addUnknownErrorFlash();
    }
  } finally {
    saving.value = false;
  }
}

async function remove(group: MemberGroup) {
  try {
    await v2().core.groups.delete({ wid: wid(), id: group.id });
  } catch {
    useFlashStore().addUnknownErrorFlash();
  }
}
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
            <template v-if="group.uids.length">{{
              group.uids.map(memberName).join(', ')
            }}</template>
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
                :options="{
                  text: () => t('workspaces.groups.delete.confirm', { name: group.name }),
                }"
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
    :is-loading="saving"
    @submit="save">
    <div :inert="saving">
      <ly-text-field
        v-model="editing.name"
        :error="nameError"
        data-id="group-name"
        class="mb-3"
        label="workspaces.groups.name"
        :autofocus="true"
        @update:model-value="nameError = undefined" />
      <ly-picker
        v-model="editing.uids"
        label="workspaces.groups.members"
        :provider="memberOptions" />
    </div>
  </ly-modal>
</template>
