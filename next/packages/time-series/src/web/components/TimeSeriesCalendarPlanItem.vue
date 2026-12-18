<script lang="ts" setup>
import { computed, inject } from 'vue';
import { ContentDropdown } from '@lyvely/web';
import { CalendarPlanItem, useCalendarPlanItemSort } from '@lyvely/calendar-plan/web';
import { TIME_SERIES_PLAN, type TimeSeriesEntry } from '../time-series.composable';
import TimeSeriesValueInput from './TimeSeriesValueInput.vue';

interface IProps {
  model: TimeSeriesEntry;
}

const props = defineProps<IProps>();
const store = inject(TIME_SERIES_PLAN)!;
const { moveUp, moveDown } = useCalendarPlanItemSort(props.model, store);

const value = computed(() => store.getDataPoint(props.model)?.value);
const disabled = computed(() => !store.canRecord(props.model));
// Numbers and timers fit next to the title, text and selections need the width of the entry.
const inline = computed(() => ['number', 'timer'].includes(props.model.config.valueType));
</script>

<template>
  <calendar-plan-item
    :model="model"
    @move-up="moveUp"
    @move-down="moveDown"
    @select-tag="store.selectTag">
    <template #menu>
      <content-dropdown :content="model" />
    </template>
    <template v-if="inline" #rating>
      <time-series-value-input
        :config="model.config"
        :value="value"
        :disabled="disabled"
        @update="store.updateValue(model, $event)"
        @start-timer="store.startTimer(model)"
        @stop-timer="store.stopTimer(model)" />
    </template>
    <template v-else #body>
      <time-series-value-input
        :config="model.config"
        :value="value"
        :disabled="disabled"
        @update="store.updateValue(model, $event)" />
    </template>
  </calendar-plan-item>
</template>
