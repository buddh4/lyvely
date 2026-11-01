<script lang="ts" setup>
import { TagModel } from '@lyvely/legacy-interface';
import { LyBadge } from '@lyvely/ui';

export interface IProps {
  tag: TagModel;
}

defineProps<IProps>();
</script>

<template>
  <ly-badge :color="tag.color" :data-id="tag.id" :data-tag-id="tag.id">
    {{ tag.name }}
  </ly-badge>
</template>

<style scoped></style>
