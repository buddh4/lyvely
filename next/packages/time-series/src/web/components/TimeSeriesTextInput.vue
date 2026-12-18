<script lang="ts" setup>
import { t } from '@lyvely/web';
import { LyEditableText } from '@lyvely/ui';

interface IProps {
  modelValue?: string;
  placeholder?: string;
  disabled?: boolean;
}

withDefaults(defineProps<IProps>(), {
  modelValue: '',
  placeholder: 'time-series.labels.text_placeholder',
  disabled: false,
});
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

// Empty text isn't a value; clearing the field keeps the last one.
const update = (value: string) => value.trim() && emit('update:modelValue', value);
</script>

<template>
  <ly-editable-text
    :model-value="modelValue"
    class="pt-2 text-sm"
    input-class="w-full"
    :rows="3"
    :maxlength="10000"
    :placeholder="t(placeholder)"
    :disabled="disabled"
    @update:model-value="update" />
</template>
