<script lang="ts" setup>
import type { ContentModel } from '@lyvely/core/shared';
import { LyMarkdownView } from '@lyvely/ui';
import type { TaskListClickEvent } from '@lyvely/ui';
import { useContentStore } from '../stores';
import { canWriteContent } from '../helpers';

export interface IProps {
  model: ContentModel;
}

const props = defineProps<IProps>();

const updateTaskListItem = (evt: TaskListClickEvent) => {
  useContentStore().updateTaskListItem(props.model, evt);
};
</script>

<template>
  <ly-markdown-view
    :md="model.content.text ?? undefined"
    :max-width="false"
    :editable="canWriteContent(model)"
    @update-task-list-item="updateTaskListItem" />
</template>

<style scoped></style>
