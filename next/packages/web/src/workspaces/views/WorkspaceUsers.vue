<script lang="ts" setup>
import { useWorkspaceStore } from '../stores';
import { storeToRefs } from 'pinia';
import { useSendInviteUsersStore } from '../../user-invitations/stores/send-invitations.store';
import { useAuthStore } from '../../auth/stores/auth.store';
import { computed } from 'vue';
import {
  MEMBERSHIP_ROLES,
  WorkspaceMembersManagePermission,
  hasRole,
  roleLevel,
  type MembershipRole,
} from '@lyvely/core/shared';
import { t } from '../../i18n';
import { v2 } from '../../core';
import { useFlashStore } from '../../ui';
import UserRelationAvatar from '../components/avatars/UserRelationAvatar.vue';
import WorkspaceGroups from '../components/WorkspaceGroups.vue';
import { toUserInfo } from '../stores/workspace.store';
import type { WorkspaceMember } from '../workspace.types';

const sendInviteStore = useSendInviteUsersStore();
const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
const { user } = storeToRefs(useAuthStore());

const members = computed(() =>
  [...(workspace.value?.members ?? [])].sort((a, b) => roleLevel(a.role) - roleLevel(b.role))
);

const canManage = computed(() => workspaceStore.hasPermission(WorkspaceMembersManagePermission));

/** Nobody may change the owner, themselves, or members above their own role, see `workspaces.setMemberRole`. */
function isManageable(member: WorkspaceMember) {
  const role = workspace.value?.role;
  return (
    canManage.value &&
    !!role &&
    member.uid !== user.value?.id &&
    member.role !== 'owner' &&
    hasRole(role, member.role)
  );
}

const assignableRoles = computed(() =>
  MEMBERSHIP_ROLES.filter(
    (role) => role !== 'owner' && !!workspace.value && hasRole(workspace.value.role, role)
  )
);

async function setRole(member: WorkspaceMember, role: MembershipRole) {
  try {
    await v2().core.workspaces.setMemberRole({ wid: workspace.value!.id, uid: member.uid, role });
  } catch (e) {
    useFlashStore().addUnknownErrorFlash();
  }
  await workspaceStore.reloadMembers();
}

async function remove(member: WorkspaceMember) {
  try {
    await v2().core.workspaces.removeMember({ wid: workspace.value!.id, uid: member.uid });
  } catch (e) {
    useFlashStore().addUnknownErrorFlash();
  }
  await workspaceStore.reloadMembers();
}

const openInviteModal = () => sendInviteStore.openModal(workspaceStore.workspace!.id);
</script>

<template>
  <ly-content-root>
    <ly-list-page v-if="workspace" title="workspaces.users.title" class="mb-2">
      <template #header-right>
        <ly-button
          class="secondary outlined mr-0.5 inline-flex items-center px-1 py-0 text-xs"
          @click="openInviteModal">
          <ly-icon name="invite" class="w-5" />
        </ly-button>
      </template>

      <div
        v-for="member in members"
        :key="member.uid"
        data-id="workspace-member"
        class="flex items-center gap-2 border-divide bg-main px-3 py-4">
        <user-relation-avatar v-if="member.uid === user?.id" />
        <ly-avatar v-else v-bind="toUserInfo(member)" :name="member.displayName" />
        <div class="min-w-0">
          <div>{{ member.displayName }}</div>
          <ly-dimmed
            v-if="member.description"
            class="text-xs"
            :text="{ plain: member.description }"
            :truncate="true" />
        </div>
        <template v-if="isManageable(member)">
          <select
            class="ml-auto rounded border border-divide bg-main px-2 py-1 text-xs"
            data-id="member-role"
            :aria-label="t('workspaces.users.role')"
            :value="member.role"
            @change="setRole(member, ($event.target as HTMLSelectElement).value as MembershipRole)">
            <option v-for="role in assignableRoles" :key="role" :value="role">
              {{ t(`workspaces.roles.${role}`) }}
            </option>
          </select>
          <ly-confirm-button
            data-id="btn-remove-member"
            class="danger text-xs"
            :title="t('workspaces.users.remove.title')"
            :options="{
              text: () => t('workspaces.users.remove.confirm', { name: member.displayName }),
            }"
            @click="remove(member)">
            <ly-icon name="delete" class="w-3.5" />
          </ly-confirm-button>
        </template>
        <ly-badge v-else class="ml-auto bg-secondary dark:text-inverted">
          {{ t(`workspaces.roles.${member.role}`) }}
        </ly-badge>
      </div>
    </ly-list-page>
    <!-- Groups are visible from the guest role on, like `groups.list`. -->
    <workspace-groups v-if="workspace && workspaceStore.verifyRoleLevel('guest')" />
  </ly-content-root>
</template>

<style scoped></style>
