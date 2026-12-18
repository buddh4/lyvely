<script lang="ts" setup>
import { computed, ref } from 'vue';
import Draggable from 'vuedraggable';
import type { CalendarInterval } from '@lyvely/dates';
import { t } from '@lyvely/web';
import { CalendarPlanSection } from '@lyvely/calendar-plan/web';
import { useTaskCalendarPlanStore } from '../tasks.store';
import TaskCalendarPlanItem from './TaskCalendarPlanItem.vue';

export interface IProps {
  interval: CalendarInterval;
}

const props = defineProps<IProps>();

const taskPlanStore = useTaskCalendarPlanStore();
const { sort } = taskPlanStore;

const showAll = ref(false);
const tasks = computed(() => taskPlanStore.getTasks(props.interval, showAll.value));
const todoTasks = computed(() => tasks.value.filter((task) => !taskPlanStore.getDone(task)));
const doneTasks = computed(() => tasks.value.filter((task) => taskPlanStore.getDone(task)));
const hasMore = computed(() => taskPlanStore.hasMore(props.interval));

const createItem = () => taskPlanStore.createItem(props.interval);
</script>

<template>
  <calendar-plan-section
    :interval="interval"
    :count="todoTasks.length"
    create-button-title="tasks.create.title"
    @create="createItem">
    <draggable
      :list="todoTasks"
      tag="div"
      drag-class="bg-main"
      class="divide-y divide-divide"
      :data-calendar-interval="interval"
      group="tasks"
      handle=".item-drag-button"
      item-key="id"
      @end="sort">
      <template #item="{ element }">
        <div data-draggable>
          <task-calendar-plan-item :model="element" />
        </div>
      </template>
    </draggable>
    <div
      v-if="doneTasks.length"
      :class="['divide-y divide-divide', { 'border-t border-divide': todoTasks.length }]">
      <task-calendar-plan-item v-for="task in doneTasks" :key="task.id" :model="task" />
    </div>
    <button
      v-if="hasMore"
      type="button"
      class="flex w-full cursor-pointer items-center justify-center border-t border-divide bg-main p-2 text-sm"
      @click="showAll = !showAll">
      {{ t(showAll ? 'tasks.calendar-plan.show-less' : 'tasks.calendar-plan.show-more') }}
    </button>
  </calendar-plan-section>
</template>
