<script lang="ts" setup>
import type { MessageModel } from '@lyvely/messages/shared';
import { ContentDetails } from '../../content';

export interface IProps {
  model: MessageModel;
}

defineProps<IProps>();
</script>

<template>
  <content-details :model="model" :show-type="false" />
</template>
