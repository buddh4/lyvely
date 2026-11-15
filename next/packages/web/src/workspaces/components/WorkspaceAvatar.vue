<script lang="ts" setup>
import { useWorkspaceStore } from '../stores';
import { computed } from 'vue';
import type { Workspace } from '../workspace.types';

export interface IProps {
  workspace?: Pick<Workspace, 'id' | 'name' | 'avatar'>;
  border?: boolean;
}

const props = withDefaults(defineProps<IProps>(), {
  workspace: undefined,
  border: true,
});

const workspace = computed(() => props.workspace || useWorkspaceStore().workspace);
</script>

<template>
  <ly-avatar
    v-if="workspace"
    :avatar="workspace.avatar ?? undefined"
    :name="workspace.name"
    :guid="workspace.id"
    :border="border" />
</template>

<style scoped></style>
