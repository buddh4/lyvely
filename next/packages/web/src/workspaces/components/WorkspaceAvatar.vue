<script lang="ts" setup>
import { useWorkspaceStore } from '../stores';
import { computed } from 'vue';
import { ProfileModel } from '@lyvely/legacy-interface';

export interface IProps {
  workspace?: Pick<ProfileModel, 'id' | 'guid' | 'name' | 'avatar'>;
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
    :avatar="workspace.avatar"
    :name="workspace.name"
    :guid="workspace.guid"
    :border="border" />
</template>

<style scoped></style>
