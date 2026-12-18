<script lang="ts" setup>
import { onBeforeMount, onUnmounted, provide, ref } from 'vue';
import { getCalendarIntervalArray } from '@lyvely/dates';
import { t, useWorkspacePermissions } from '@lyvely/web';
import { CalendarPlanner, CalendarPlanFilterNavigation } from '@lyvely/calendar-plan/web';
import { LyAlert, LyContentPanel, LyFloatingAddButton, LyIcon } from '@lyvely/ui';
import type { Permission } from '@lyvely/core/shared';
import { TIME_SERIES_PLAN, type TimeSeriesPlanView } from '../time-series.composable';
import TimeSeriesCalendarPlanSection from './TimeSeriesCalendarPlanSection.vue';

interface IProps {
  store: TimeSeriesPlanView;
  createPermission: Permission;
  icon: string;
  /** Prefix of the module's texts, e.g. `habits`. */
  i18nPrefix: string;
}

const props = defineProps<IProps>();
provide(TIME_SERIES_PLAN, props.store);

const { filter, loadModels, startWatch, reset, createItem, isEmpty } = props.store;
const loaded = ref(false);
const { isAllowed: canCreate } = useWorkspacePermissions(props.createPermission);

const create = () => {
  if (canCreate.value) void createItem();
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
    <time-series-calendar-plan-section
      v-for="interval in getCalendarIntervalArray()"
      :key="interval"
      :interval="interval"
      :i18n-prefix="i18nPrefix" />
  </calendar-planner>
  <ly-content-panel v-else-if="loaded">
    <ly-alert
      :class="[{ 'cursor-pointer': canCreate }, 'justify-center bg-main']"
      :role="canCreate ? 'button' : ''"
      @click="create">
      <div class="flex flex-col items-center justify-center">
        <ly-icon :name="icon" class="w-20 text-gray-300 dark:text-gray-500" />
        <span v-if="canCreate" class="font-semibold">{{
          t(`${i18nPrefix}.calendar-plan.empty-create`)
        }}</span>
        <span v-else class="font-semibold">{{ t(`${i18nPrefix}.calendar-plan.empty`) }}</span>
      </div>
    </ly-alert>
  </ly-content-panel>

  <ly-floating-add-button v-if="canCreate" @click="create" />
</template>
