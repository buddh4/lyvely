<script lang="ts" setup>
import type {
  DataPointValue,
  DataPointValueInput,
  SelectionValue,
  TimerValue,
  TimeSeriesConfig,
} from '../../shared';
import TimeSeriesNumberInput from './TimeSeriesNumberInput.vue';
import TimeSeriesTimerInput from './TimeSeriesTimerInput.vue';
import TimeSeriesSelectionInput from './TimeSeriesSelectionInput.vue';
import TimeSeriesTextInput from './TimeSeriesTextInput.vue';

interface IProps {
  config: TimeSeriesConfig;
  value?: DataPointValue;
  disabled?: boolean;
}

withDefaults(defineProps<IProps>(), { value: undefined, disabled: false });
defineEmits<{ update: [value: DataPointValueInput]; startTimer: []; stopTimer: [] }>();
</script>

<template>
  <time-series-number-input
    v-if="config.valueType === 'number'"
    :model-value="value as number | undefined"
    :config="config"
    :disabled="disabled"
    @update:model-value="$emit('update', $event)" />
  <time-series-timer-input
    v-else-if="config.valueType === 'timer'"
    :model-value="value as TimerValue | undefined"
    :config="config"
    :startable="!disabled"
    @update:model-value="$emit('update', $event)"
    @start-timer="$emit('startTimer')"
    @stop-timer="$emit('stopTimer')" />
  <time-series-selection-input
    v-else-if="config.valueType === 'selection'"
    :model-value="value as SelectionValue | undefined"
    :config="config"
    :disabled="disabled"
    @update:model-value="$emit('update', $event)" />
  <time-series-text-input
    v-else-if="config.valueType === 'text'"
    :model-value="value as string | undefined"
    :disabled="disabled"
    @update:model-value="$emit('update', $event)" />
</template>
