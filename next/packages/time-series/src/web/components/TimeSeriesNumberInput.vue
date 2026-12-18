<script lang="ts" setup>
import { computed } from 'vue';
import { LyCheckboxRange, LyNumberField, LyRange } from '@lyvely/ui';
import type { TimeSeriesConfig } from '../../shared';

interface IProps {
  modelValue?: number;
  config: TimeSeriesConfig;
  disabled?: boolean;
}

const props = withDefaults(defineProps<IProps>(), { modelValue: 0, disabled: false });
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();

const selection = computed({
  get: () => props.modelValue,
  set: (value: number) => emit('update:modelValue', value),
});

const inputColorClass = computed(() => {
  if (props.config.min && selection.value <= props.config.min) return 'warning';
  if (selection.value) return 'success';
  return '';
});

const inputBorderColorClass = computed(() =>
  inputColorClass.value ? `border-${inputColorClass.value}` : ''
);
</script>

<template>
  <div style="max-width: 150px">
    <ly-checkbox-range
      v-if="config.inputType === 'checkbox'"
      v-model:selection="selection"
      :min="config.min"
      :max="config.max || 1"
      :optimal="config.optimal"
      :disabled="disabled" />
    <ly-number-field
      v-else-if="config.inputType === 'spinner'"
      v-model="selection"
      :input-class="['text-sm bg-main', inputBorderColorClass]"
      :min="0"
      :max="config.max"
      :disabled="disabled" />
    <div v-else-if="config.inputType === 'range'" class="flex items-center gap-2">
      <span class="text-sm">{{ selection }}</span>
      <ly-range
        v-model="selection"
        :input-class="inputColorClass"
        input-style="max-width: 130px; direction: rtl;"
        :min="0"
        :max="config.max || 10"
        :disabled="disabled" />
    </div>
  </div>
</template>
