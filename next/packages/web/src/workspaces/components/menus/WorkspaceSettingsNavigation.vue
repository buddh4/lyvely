<script lang="ts" setup>
import { useWorkspaceMenu } from '../../composables';
import { MENU_WORKSPACE_SETTINGS } from '../../workspace.constants';
import { LyTabMenuEntry } from '@lyvely/ui';

const { enabledMenuEntries } = useWorkspaceMenu(MENU_WORKSPACE_SETTINGS);
</script>

<template>
  <div class="flex gap-1 overflow-auto pb-2 text-xs md:mx-2 md:pb-5 md:text-sm">
    <ly-tab-menu-entry
      v-for="menuEntry in enabledMenuEntries"
      :key="menuEntry.id"
      :entry="menuEntry"
      aria-controls="workspace-settings-content" />
  </div>
</template>

<style lang="postcss"></style>
