<script lang="ts" setup>
import WorkspaceSettingsNavigation from '../components/menus/WorkspaceSettingsNavigation.vue';
import WorkspaceLayout from './WorkspaceLayout.vue';
import { LyContentRoot } from '@lyvely/ui';
</script>

<template>
  <workspace-layout>
    <ly-content-root>
      <workspace-settings-navigation />
      <div id="workspace-settings-content">
        <slot>
          <router-view></router-view>
        </slot>
      </div>
    </ly-content-root>
  </workspace-layout>
</template>

<style scoped></style>
