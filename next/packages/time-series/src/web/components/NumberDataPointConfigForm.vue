<script lang="ts" setup>
import { LyButton, LyIcon, LyNumberField, LyTimeNumberInput } from '@lyvely/ui';
import { t } from '@lyvely/web';
import type { DataPointInputType, TimeSeriesSettings } from '../../shared';

interface IProps {
  modelValue: Partial<TimeSeriesSettings> & { score?: number };
  /** Shows the score field, e.g. for habits. */
  score?: boolean;
  /** Offers a timer as input type. */
  timer?: boolean;
}

const props = withDefaults(defineProps<IProps>(), { score: false, timer: false });

const inputTypes: DataPointInputType[] = ['checkbox', 'spinner', 'range'];

function setInputType(inputType: DataPointInputType) {
  const model = props.modelValue;
  model.inputType = inputType;
  model.valueType = inputType === 'timer' ? 'timer' : 'number';
  if (inputType === 'checkbox' && (model.max ?? 0) > 8) model.max = 8;
}
</script>

<template>
  <div class="flex flex-col gap-2 rounded border border-divide bg-highlight p-3 dark:bg-main">
    <div class="flex items-stretch justify-between gap-2">
      <ly-button
        v-for="inputType in inputTypes"
        :key="inputType"
        class="secondary outlined w-full text-xs"
        :active="modelValue.valueType !== 'timer' && modelValue.inputType === inputType"
        @click="setInputType(inputType)">
        {{ t(`time-series.input_types.${inputType}`) }}
      </ly-button>
      <ly-button
        v-if="timer"
        class="secondary outlined w-full text-xs"
        :active="modelValue.valueType === 'timer'"
        @click="setInputType('timer')">
        {{ t('time-series.input_types.timer') }}
      </ly-button>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <template v-if="modelValue.valueType === 'timer'">
        <ly-time-number-input property="min" label="time-series.fields.min" />
        <ly-time-number-input property="optimal" label="time-series.fields.optimal" />
        <ly-time-number-input property="max" label="time-series.fields.max" />
      </template>
      <template v-else>
        <ly-number-field property="min" label="time-series.fields.min" :min="0" />
        <ly-number-field property="optimal" label="time-series.fields.optimal" :min="0" />
        <ly-number-field
          property="max"
          label="time-series.fields.max"
          :min="1"
          :max="modelValue.inputType === 'checkbox' ? 8 : undefined" />
      </template>

      <div v-if="score" class="flex flex-col gap-2">
        <ly-number-field
          property="score"
          label="time-series.fields.score"
          :mb="0"
          :steps="1"
          :max="100"
          :min="-100" />
        <div
          v-if="modelValue.valueType === 'timer'"
          class="flex h-full gap-2 rounded border border-divide bg-highlight p-2 text-xs text-dimmed">
          <ly-icon name="info" class="text-info-light" />
          <span>{{ t('time-series.timer_score_info') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
