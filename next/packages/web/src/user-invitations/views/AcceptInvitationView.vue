<script lang="ts" setup>
import { useRouter } from 'vue-router';
import { isRpcError, v2 } from '../../core';
import type { InvitationInfo } from '../user-invitations.types';
import { computed, onMounted, ref } from 'vue';
import { workspaceIdPath } from '../../workspaces/routes/workspace-route.helper';
import { LyCenteredPanel } from '@lyvely/ui';

const router = useRouter();

const wid = router.currentRoute.value.query.pid as string;
const userInviteInfo = ref<InvitationInfo>();
const error = ref<string>();

async function accept() {
  if (!userInviteInfo.value) return;
  await v2().core.invitations.accept({ wid });
  // TODO: We do a full refresh in order to reconnect to live, move to router after the live handling is fixed
  document.location = workspaceIdPath(wid);
}

function decline() {
  if (!userInviteInfo.value) return;
  // TODO: as long as the notification is not invalidated we should not invalidate the invitation here
  if (window.history.length) {
    router.back();
  } else {
    toHome();
  }
}

function toHome() {
  router.push('/');
}

onMounted(async () => {
  v2()
    .core.invitations.mine({ wid })
    .then((info) => {
      userInviteInfo.value = info;
    })
    .catch((err: unknown) => {
      if (isRpcError(err, 'NOT_FOUND')) {
        error.value = 'invitations.errors.invalid';
      } else {
        error.value = 'error.unknown';
      }
    });
});

const title = computed(() => (error.value?.length ? 'error.title' : 'invitations.accept.headline'));
</script>

<template>
  <ly-centered-panel :title="title">
    <template #body>
      <div v-if="userInviteInfo" class="flex flex-col">
        <div class="flex items-center justify-center gap-1">
          <ly-avatar :name="userInviteInfo.inviter.displayName" :guid="userInviteInfo.inviter.id" />
          <span class="text-sm font-bold">{{ userInviteInfo.inviter.displayName }}</span>
        </div>
        <div class="m-2 flex items-center justify-center">
          <ly-icon name="envelope-open" class="w-12 text-secondary" />
        </div>

        <div class="flex items-center justify-center gap-1">
          <ly-avatar :name="userInviteInfo.workspaceName ?? ''" :guid="wid" />
          <span class="text-sm font-bold">{{ userInviteInfo.workspaceName }}</span>
        </div>
      </div>

      <div v-else-if="error?.length" class="flex flex-col justify-center">
        <ly-alert :text="error" type="danger" />
      </div>

      <div v-else>
        <ly-loader />
      </div>
    </template>

    <template #footer>
      <div v-if="error?.length" class="flex items-center justify-center gap-1">
        <ly-button class="primary" text="common.back_to_home" @click="toHome" />
      </div>
      <div v-else class="flex items-center justify-center gap-1">
        <ly-button class="secondary" text="common.decline" @click="decline" />
        <ly-button class="primary" text="common.accept" @click="accept" />
      </div>
    </template>
  </ly-centered-panel>
</template>
