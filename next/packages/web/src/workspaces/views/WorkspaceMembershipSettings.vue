<script lang="ts" setup>
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore, useUpdateWorkspaceMembershipSettingsStore } from '../stores';
import { I18nModelValidator, t } from '../../i18n';
import { AvatarModel, useProfileMembershipClient } from '@lyvely/legacy-interface';
import type { Avatar } from '../../core';
import UserRelationAvatar from '../components/avatars/UserRelationAvatar.vue';
import { UpdateAvatarModal } from '../../avatars';
import { useAuthStore } from '../../auth';

const workspaceStore = useWorkspaceStore();
const membershipSettingsStore = useUpdateWorkspaceMembershipSettingsStore();

const { model } = storeToRefs(membershipSettingsStore);

const membership = computed(() => workspaceStore.workspace!.getMembership());

const showUpdateAvatarModal = ref(false);

const validator = computed(() => membershipSettingsStore.validator as I18nModelValidator);

const client = useProfileMembershipClient();

const uploadAvatar = (file: File) => {
  const formData = new FormData();
  formData.append('file', file, file.name);
  // The v1 client is replaced when membership settings move to v2.
  return client.updateAvatar(formData) as unknown as Promise<Avatar>;
};

const onAvatarUpdate = (avatar: Pick<AvatarModel, 'guid'>) => {
  const { user } = useAuthStore();
  if (!user || !membership.value) return;

  membership.value.userInfo.guid = avatar.guid;
  workspaceStore.getUserInfo(user.id).then((userInfo) => {
    if (!userInfo) return;
    userInfo!.guid = avatar.guid;
  });
};
</script>

<template>
  <ly-list-page title="workspaces.settings.membership.headline" aria-label="tags.view.aria.title">
    <ly-list-page-section>
      <div class="flex items-center">
        <ly-icon name="info" class="info mr-1" />
        <i18n-t
          keypath="workspaces.settings.membership.your_role"
          tag="span"
          class="text-center text-sm text-dimmed">
          <template #role>
            <b v-if="membership">{{ t(`workspaces.roles.${membership.role}`) }}</b>
          </template>
        </i18n-t>
      </div>
    </ly-list-page-section>

    <ly-list-page-section>
      <ly-form-model
        id="workspace-membership-settings"
        v-model="model"
        :validator="validator"
        :status="membershipSettingsStore.status"
        label-key="workspaces.settings.membership">
        <div class="mb-2 flex flex-row items-stretch">
          <div class="relative w-full">
            <ly-text-field property="displayName" class="mb-0" />
          </div>
          <button
            type="button"
            data-id="btn-change-avatar"
            class="ml-3 flex w-20 cursor-pointer items-center justify-center rounded border border-divide bg-highlight"
            @click="showUpdateAvatarModal = true">
            <user-relation-avatar data-id="user-relation-avatar" class="m-3" />
          </button>
          <update-avatar-modal
            v-model="showUpdateAvatarModal"
            :upload="uploadAvatar"
            @success="onAvatarUpdate" />
        </div>

        <ly-textarea property="description" />
      </ly-form-model>

      <div class="mt-2 flex md:mt-4">
        <ly-button
          data-id="btn-submit-settings"
          class="primary ml-auto text-xs"
          @click="membershipSettingsStore.update">
          {{ t('common.update') }}
        </ly-button>
      </div>
    </ly-list-page-section>

    <ly-list-page-section class="bg-red-200 dark:bg-red-950">
      <div class="flex">
        <ly-confirm-button
          data-id="btn-revoke"
          class="danger ml-auto text-xs"
          :options="{ text: 'workspaces.settings.membership.revoke.confirm' }"
          text="workspaces.settings.membership.revoke.title"
          @click="membershipSettingsStore.revoke" />
      </div>
    </ly-list-page-section>
  </ly-list-page>
</template>

<style scoped></style>
