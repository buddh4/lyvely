<script lang="ts" setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore, useUpdateWorkspaceMembershipSettingsStore } from '../stores';
import { t } from '../../i18n';

const workspaceStore = useWorkspaceStore();
const membershipSettingsStore = useUpdateWorkspaceMembershipSettingsStore();
const { membership } = storeToRefs(workspaceStore);
const canLeave = computed(() => membership.value?.role !== 'owner');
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

    <ly-list-page-section v-if="canLeave" class="bg-red-200 dark:bg-red-950">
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
