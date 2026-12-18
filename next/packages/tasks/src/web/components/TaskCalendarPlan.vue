<script lang="ts" setup>
import { onBeforeMount, onUnmounted, ref } from 'vue';
import { getCalendarIntervalArray } from '@lyvely/dates';
import { t, translate, usePageStore, useWorkspacePermissions } from '@lyvely/web';
import { CalendarPlanner, CalendarPlanFilterNavigation } from '@lyvely/calendar-plan/web';
import { LyAlert, LyContentPanel, LyFloatingAddButton, LyIcon } from '@lyvely/ui';
import { CreateTaskPermission } from '../../shared';
import { useTaskCalendarPlanStore } from '../tasks.store';
import TaskCalendarPlanSection from './TaskCalendarPlanSection.vue';

const taskPlanStore = useTaskCalendarPlanStore();
const { filter, loadModels, startWatch, reset, createItem, isEmpty } = taskPlanStore;

usePageStore().setTitle([translate('tasks.title')]);

const loaded = ref(false);

const { isAllowed: canCreateTask } = useWorkspacePermissions(CreateTaskPermission);

const createTask = () => {
  if (!canCreateTask.value) return;
  void createItem();
};

onBeforeMount(() => loadModels().then(() => (loaded.value = true)));
const unwatch = startWatch();
onUnmounted(() => {
  unwatch();
  void reset();
});
</script>

<template>
  <calendar-plan-filter-navigation :filter="filter" />
  <calendar-planner v-if="!isEmpty()">
    <task-calendar-plan-section
      v-for="interval in getCalendarIntervalArray()"
      :key="interval"
      :interval="interval" />
  </calendar-planner>
  <ly-content-panel v-else-if="loaded">
    <ly-alert
      :class="[{ 'cursor-pointer': canCreateTask }, 'justify-center bg-main']"
      :role="canCreateTask ? 'button' : ''"
      @click="createTask">
      <div class="flex flex-col items-center justify-center">
        <ly-icon name="task" class="w-20 text-gray-300 dark:text-gray-500" />
        <span v-if="canCreateTask" class="font-semibold">{{
          t('tasks.calendar-plan.empty-create')
        }}</span>
        <span v-else class="font-semibold">{{ t('tasks.calendar-plan.empty') }}</span>
      </div>
    </ly-alert>
  </ly-content-panel>

  <ly-floating-add-button v-if="canCreateTask" @click="createTask" />
</template>
