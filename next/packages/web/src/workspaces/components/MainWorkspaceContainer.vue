<script lang="ts" setup>
import WorkspaceTopNavigation from '../components/menus/WorkspaceTopNavigation.vue';
import { useWorkspaceStore } from '../stores';
import { storeToRefs } from 'pinia';

export interface IProps {
  width?: 'xs' | 'sm' | 'lg' | 'xl' | 'full';
}

const props = withDefaults(defineProps<IProps>(), {
  width: 'lg',
});

const { workspace } = storeToRefs(useWorkspaceStore());
</script>

<template>
  <workspace-top-navigation v-if="workspace" :key="workspace.id" />
  <ly-main-container v-if="workspace" :key="workspace.id" v-bind="props">
    <slot></slot>
  </ly-main-container>
</template>

<style scoped></style>
