<script lang="ts" setup>
import { useAuthStore } from '../../auth/stores/auth.store';
import { useMyWorkspacesStore } from '../../workspaces/stores/my-workspaces.store';
import { storeToRefs } from 'pinia';
import { ref } from 'vue';
import { v2, type Avatar } from '../../core';
import { UserAvatar } from '../../users';
import { UpdateAvatarModal } from '../../avatars';

const authStore = useAuthStore();
const { user } = storeToRefs(authStore);
const workspaces = await useMyWorkspacesStore().getWorkspaces();
const groupCount = workspaces.filter((w) => w.type === 'group').length;
const userWorkspaceCount = workspaces.filter((w) => w.type === 'user').length;

const showUpdateAvatarModal = ref(false);
const uploadAvatar = (file: File) => v2().core.account.setAvatar({ file });

function onAvatarUpdate(avatar: Avatar) {
  if (!user.value) return;
  user.value.avatar = avatar;
}
</script>

<template>
  <div v-if="user" class="flex items-center justify-center">
    <button
      type="button"
      data-id="btn-change-avatar"
      role="button"
      class="relative m-5 cursor-pointer"
      @click="showUpdateAvatarModal = true">
      <user-avatar data-id="my-account-avatar" class="border-main h-16 w-16 border text-xl" />
      <div
        class="border-main absolute bottom-0 right-0 flex h-6 w-6 justify-center rounded-full border bg-shadow">
        <ly-icon name="camera" class="color-main p-0.5" />
      </div>
    </button>
    <update-avatar-modal
      v-model="showUpdateAvatarModal"
      :upload="uploadAvatar"
      @success="onAvatarUpdate" />
    <div class="flex flex-col px-2 py-5">
      <h2 class="text-xl font-bold">{{ user.displayName }}</h2>
      <div class="flex">
        <div class="mr-2 flex items-center">
          <span class="mr-1 font-bold">{{ userWorkspaceCount }}</span>
          <span class="text-sm">Workspaces</span>
        </div>
        <div class="flex items-center">
          <span class="mr-1 font-bold">{{ groupCount }}</span>
          <span class="text-sm">Groups</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped></style>
