<script lang="ts" setup>
import { useRouter } from 'vue-router';
import {
  UserInvitationInfo,
  useUserInvitationsClient,
  DocumentNotFoundException,
} from '@lyvely/legacy-interface';
import { computed, onMounted, ref } from 'vue';
import { workspaceIdPath, workspaceIdRoute } from '../../workspaces/routes/workspace-route.helper';
import { LyCenteredPanel } from '@lyvely/ui';

const router = useRouter();

const token = router.currentRoute.value.query.pid as string;
const userInviteInfo = ref<UserInvitationInfo>();
const userInvitationsClient = useUserInvitationsClient();
const error = ref<string>();

async function accept() {
  if (!userInviteInfo.value) return;
  const pid = userInviteInfo.value!.pid;
  await userInvitationsClient.accept(pid);
  //await router.push(workspaceIdRoute(pid));
  // TODO: We do a full refresh in order to reconnect to live, move to router after the live handling is fixed
  document.location = workspaceIdPath(pid);
}

function decline() {
  if (!userInviteInfo.value) return;
  // TODO: as long as the notification is not invalidated we should not invalidate the invitation here
  //invitationsService.decline(userInviteInfo.value!.pid);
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
  userInvitationsClient
    .getUserInvitationInfo(token as string)
    .then((info) => {
      userInviteInfo.value = info;
    })
    .catch((err: unknown) => {
      if (err instanceof DocumentNotFoundException) {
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
          <ly-avatar :name="userInviteInfo.hostName" :guid="userInviteInfo.hostGuid" />
          <span class="text-sm font-bold">{{ userInviteInfo.hostName }}</span>
        </div>
        <div class="m-2 flex items-center justify-center">
          <ly-icon name="envelope-open" class="w-12 text-secondary" />
        </div>

        <div class="flex items-center justify-center gap-1">
          <ly-avatar :name="userInviteInfo.profileName" :guid="userInviteInfo.profileGuid" />
          <span class="text-sm font-bold">{{ userInviteInfo.profileName }}</span>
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
