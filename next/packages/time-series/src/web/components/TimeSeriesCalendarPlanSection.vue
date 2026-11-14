<script lang="ts" setup>
import { computed, inject } from 'vue';
import Draggable from 'vuedraggable';
import type { CalendarInterval } from '@lyvely/dates';
import { CalendarPlanSection } from '@lyvely/calendar-plan/web';
import { TIME_SERIES_PLAN } from '../time-series.composable';
import TimeSeriesCalendarPlanItem from './TimeSeriesCalendarPlanItem.vue';

interface IProps {
  interval: CalendarInterval;
  i18nPrefix: string;
}

const props = defineProps<IProps>();
const store = inject(TIME_SERIES_PLAN)!;
const models = computed(() => store.getModels(props.interval));
</script>

<template>
  <calendar-plan-section
    :interval="interval"
    :count="models.length"
    :create-button-title="`${i18nPrefix}.create.title`"
    @create="store.createItem(interval)">
    <draggable
      :list="models"
      tag="div"
      drag-class="bg-main"
      class="divide-y divide-divide"
      :data-calendar-interval="interval"
      :group="i18nPrefix"
      handle=".item-drag-button"
      item-key="id"
      @end="store.sort">
      <template #item="{ element }">
        <div data-draggable>
          <time-series-calendar-plan-item :model="element" />
        </div>
      </template>
    </draggable>
  </calendar-plan-section>
</template>
