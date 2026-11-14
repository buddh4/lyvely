<script lang="ts" setup>
import { computed } from 'vue';
import { TimerState } from '@lyvely/web';
import type { TimerValue, TimeSeriesConfig } from '../../shared';

interface IProps {
  modelValue?: TimerValue;
  config: TimeSeriesConfig;
  startable: boolean;
}

const props = defineProps<IProps>();
defineEmits<{ 'update:modelValue': [value: { ms: number }]; startTimer: []; stopTimer: [] }>();

const timer = computed(() => props.modelValue?.timer ?? { spans: [] });
</script>

<template>
  <timer-state
    :model="timer"
    :min="config.min"
    :max="config.max"
    :optimal="config.optimal"
    :startable="startable"
    @start="$emit('startTimer')"
    @stop="$emit('stopTimer')"
    @update="(ms: number) => $emit('update:modelValue', { ms })" />
</template>
