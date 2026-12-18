<script lang="ts" setup>
import { computed, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { FollowWorkspacePermission } from '@lyvely/core/shared';
import { v2 } from '../../core';
import { useFlashStore } from '../../ui';
import { useWorkspaceStore } from '../stores';

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
const busy = ref(false);

/** Members don't follow; other signed-in users may, if the workspace lets them. */
const following = computed(() => workspace.value?.role === 'follower');
const canFollow = computed(
  () => workspace.value?.role === 'user' && workspaceStore.hasPermission(FollowWorkspacePermission)
);

async function toggle() {
  const wid = workspace.value!.id;
  busy.value = true;
  try {
    await (following.value
      ? v2().core.workspaces.unfollow({ wid })
      : v2().core.workspaces.follow({ wid }));
    workspaceStore.updateWorkspace(await v2().core.workspaces.get({ wid }));
  } catch {
    useFlashStore().addUnknownErrorFlash();
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <ly-button
    v-if="following || canFollow"
    data-id="btn-follow-workspace"
    class="secondary outlined px-2 py-0.5 text-xs"
    :disabled="busy"
    :text="following ? 'workspaces.follow.unfollow' : 'workspaces.follow.follow'"
    @click="toggle" />
</template>
