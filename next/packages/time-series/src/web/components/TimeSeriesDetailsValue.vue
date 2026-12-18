<script lang="ts" setup>
import { computed, onMounted, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { t } from '@lyvely/web';
import { LyButton } from '@lyvely/ui';
import { useCalendarPlanNavigation, useCalendarPlanStore } from '@lyvely/calendar-plan/web';
import type { TimeSeriesEntry, TimeSeriesPlanView } from '../time-series.composable';
import TimeSeriesValueInput from './TimeSeriesValueInput.vue';

interface IProps {
  model: TimeSeriesEntry;
  store: TimeSeriesPlanView;
}

const props = defineProps<IProps>();
const { date } = storeToRefs(useCalendarPlanStore());
const {
  title,
  accessibleTitle,
  leftCaret,
  rightCaret,
  prevTitle,
  nextTitle,
  incrementTiming,
  decrementTiming,
} = useCalendarPlanNavigation(props.model.config.interval);

const value = computed(() => props.store.getDataPoint(props.model)?.value);
const disabled = computed(() => !props.store.canRecord(props.model));

onMounted(() => props.store.loadDataPoints());
watch(date, () => props.store.loadDataPoints());
</script>

<template>
  <div class="flex flex-col items-center gap-2">
    <div class="flex items-center">
      <ly-button
        v-if="leftCaret"
        :aria-label="t('calendar-plan.aria.nav-back', { time: prevTitle })"
        class="py-0 no-underline"
        @click="decrementTiming">
        {{ leftCaret }}
      </ly-button>
      <span class="select-none text-xs font-bold" :aria-label="accessibleTitle">{{ title }}</span>
      <ly-button
        v-if="rightCaret"
        :aria-label="t('calendar-plan.aria.nav-next', { time: nextTitle })"
        class="py-0 no-underline"
        @click="incrementTiming">
        {{ rightCaret }}
      </ly-button>
    </div>
    <time-series-value-input
      :config="model.config"
      :value="value"
      :disabled="disabled"
      @update="store.updateValue(model, $event)"
      @start-timer="store.startTimer(model)"
      @stop-timer="store.stopTimer(model)" />
  </div>
</template>
