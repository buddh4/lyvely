<script lang="ts" setup>
import type { Tag } from '../../workspaces/workspace.types';
import { LyBadge } from '@lyvely/ui';

export interface IProps {
  tag: Tag;
}

defineProps<IProps>();
</script>

<template>
  <ly-badge :color="tag.color" :data-id="tag.id" :data-tag-id="tag.id">
    {{ tag.name }}
  </ly-badge>
</template>

<style scoped></style>
