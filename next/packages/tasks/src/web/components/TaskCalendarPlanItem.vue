<script lang="ts" setup>
import { computed } from 'vue';
import { ContentDropdown, TimerState } from '@lyvely/web';
import { LyCheckbox } from '@lyvely/ui';
import {
  CalendarPlanItem,
  useCalendarPlanItem,
  useCalendarPlanItemSort,
} from '@lyvely/calendar-plan/web';
import type { TaskModel } from '../../shared';
import { useTaskCalendarPlanStore } from '../tasks.store';

export interface IProps {
  model: TaskModel;
}

const props = defineProps<IProps>();
const taskStore = useTaskCalendarPlanStore();
const { selectTag } = taskStore;
const { isDisabled } = useCalendarPlanItem(props.model);
const { moveUp, moveDown } = useCalendarPlanItemSort(props.model, taskStore);

const isDone = computed(() => !!taskStore.getDone(props.model));
const timer = computed(() => taskStore.getTimer(props.model));

const selection = computed({
  get: () => isDone.value,
  set: (done: boolean) => taskStore.setTaskSelection(props.model, done),
});
</script>

<template>
  <calendar-plan-item
    :model="model"
    :draggable="!isDone"
    @move-up="moveUp"
    @move-down="moveDown"
    @select-tag="selectTag">
    <template #menu>
      <content-dropdown :content="model" />
    </template>
    <template #pre-title>
      <div>
        <ly-checkbox
          v-model="selection"
          class="mr-2"
          :disabled="isDisabled"
          :aria-label="model.content.title ?? ''" />
      </div>
    </template>
    <template #rating>
      <timer-state
        :startable="!isDisabled && !isDone"
        :model="timer"
        :show-time-on-init="isDone"
        @start="taskStore.startTimer(model)"
        @stop="taskStore.stopTimer(model)"
        @update="(value: number) => taskStore.updateTimer(model, value)" />
    </template>
  </calendar-plan-item>
</template>
