<script lang="ts" setup>
import { computed, onMounted } from 'vue';
import { canWriteContent, ContentDetails, ContentMarkdown, t, TimerState } from '@lyvely/web';
import { LyButton, LyIcon } from '@lyvely/ui';
import { UserStrategy } from '@lyvely/core/shared';
import type { TaskModel } from '../../shared';
import { ROUTE_TASKS_HOME_NAME } from '../tasks.constants';
import { useTaskCalendarPlanStore } from '../tasks.store';

export interface IProps {
  model: TaskModel;
}

const props = defineProps<IProps>();
const taskStore = useTaskCalendarPlanStore();

onMounted(() => taskStore.loadUserStates());

const isDone = computed(() => !!taskStore.getDone(props.model));
const timer = computed(() => taskStore.getTimer(props.model));
// Members close per-user tasks for themselves; shared tasks need the right to edit them.
const canChange = computed(() =>
  props.model.config.userStrategy === UserStrategy.PerUser ? true : canWriteContent(props.model)
);
</script>

<template>
  <content-details :model="model">
    <template #image>
      <div
        :class="[
          'flex h-8 w-8 justify-center rounded-full border bg-main',
          isDone ? 'border-success' : 'border-divide',
        ]">
        <router-link :to="{ name: ROUTE_TASKS_HOME_NAME }">
          <ly-icon name="task" :class="isDone ? 'text-success' : 'text-main'" />
        </router-link>
      </div>
    </template>
    <template #body>
      <div v-if="model.content.text?.length" class="mb-2 text-sm">
        <content-markdown :model="model" />
      </div>
      <div class="flex justify-end">
        <timer-state
          :startable="!isDone && !model.meta.archived"
          :model="timer"
          :show-time-on-init="isDone"
          @start="taskStore.startTimer(model)"
          @stop="taskStore.stopTimer(model)"
          @update="(value: number) => taskStore.updateTimer(model, value)" />
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end">
        <ly-button
          v-if="isDone && canChange"
          class="secondary outlined text-xs"
          @click="taskStore.setTaskSelection(model, false)">
          <ly-icon name="loop" class="text-main-light h-3.5 w-3.5" />
          {{ t('tasks.buttons.open') }}
        </ly-button>
        <ly-button
          v-else-if="canChange"
          class="secondary outlined inline-flex items-center gap-1 text-xs"
          @click="taskStore.setTaskSelection(model, true)">
          <ly-icon name="check" class="text-main-light h-3.5 w-3.5" />
          {{ t('tasks.buttons.close') }}
        </ly-button>
        <div
          v-else-if="isDone"
          class="rounded border border-success px-2.5 py-1.5 text-sm text-success">
          <ly-icon name="check" class="text-main-light h-3.5 w-3.5" />
          {{ t('tasks.state.done') }}
        </div>
        <div v-else class="rounded border border-warning px-2.5 py-1.5 text-sm text-warning">
          <ly-icon name="loop" class="text-main-light h-3.5 w-3.5" />
          {{ t('tasks.state.undone') }}
        </div>
      </div>
    </template>
  </content-details>
</template>
