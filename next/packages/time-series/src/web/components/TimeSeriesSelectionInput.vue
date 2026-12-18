<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import { t } from '@lyvely/web';
import { LyCheckbox, LyRadio, LySelect } from '@lyvely/ui';
import { SELECTION_OTHER_OPTION, type SelectionValue, type TimeSeriesConfig } from '../../shared';

interface IProps {
  modelValue?: SelectionValue;
  config: TimeSeriesConfig;
  disabled?: boolean;
}

const props = withDefaults(defineProps<IProps>(), {
  modelValue: () => ({ selection: [] }),
  disabled: false,
});
const emit = defineEmits<{ 'update:modelValue': [value: SelectionValue] }>();

const otherValue = ref(props.modelValue.otherValue ?? '');
watch(
  () => props.modelValue.otherValue,
  (value) => (otherValue.value = value ?? '')
);

const options = computed(() => [
  ...(props.config.options ?? []).map((value) => ({ label: { plain: value }, value })),
  ...(props.config.allowOther
    ? [{ label: 'time-series.labels.other', value: SELECTION_OTHER_OPTION }]
    : []),
]);

function emitSelection(selection: string[]) {
  // The other option only counts with a value; it is sent once one was entered.
  const withOther = selection.includes(SELECTION_OTHER_OPTION);
  if (withOther && !otherValue.value.trim()) return;
  emit(
    'update:modelValue',
    withOther ? { selection, otherValue: otherValue.value } : { selection }
  );
}

const selection = computed({
  get: () => props.modelValue.selection,
  set: (selection: string[]) => emitSelection(selection),
});

const singleSelection = computed({
  get: () => props.modelValue.selection[0] ?? '',
  set: (value: string) => emitSelection([value]),
});

/** The other option was picked, but has no value yet. */
const pendingOther = ref(false);
const showOther = computed(
  () => pendingOther.value || props.modelValue.selection.includes(SELECTION_OTHER_OPTION)
);

function toggleOther(checked: boolean) {
  pendingOther.value = checked;
  if (!checked) emitSelection(selection.value.filter((key) => key !== SELECTION_OTHER_OPTION));
}

function selectRadio(value: string) {
  pendingOther.value = value === SELECTION_OTHER_OPTION;
  if (!pendingOther.value) emitSelection([value]);
}

function submitOther() {
  const others =
    props.config.inputType === 'checkbox'
      ? props.modelValue.selection.filter((key) => key !== SELECTION_OTHER_OPTION)
      : [];
  emitSelection([...others, SELECTION_OTHER_OPTION]);
}
</script>

<template>
  <div class="flex flex-col gap-2 pt-2">
    <template v-if="config.inputType === 'checkbox'">
      <div v-for="option in config.options" :key="option" class="ml-2">
        <ly-checkbox
          v-model="selection"
          :label="{ plain: option }"
          :value="option"
          :disabled="disabled" />
      </div>
      <div v-if="config.allowOther" class="ml-2">
        <ly-checkbox
          :model-value="showOther"
          label="time-series.labels.other"
          :disabled="disabled"
          @update:model-value="toggleOther" />
      </div>
    </template>
    <ly-select
      v-else-if="config.inputType === 'dropdown'"
      v-model="singleSelection"
      style="min-width: 33.333333%"
      :options="options"
      :disabled="disabled" />
    <template v-else-if="config.inputType === 'radio'">
      <div v-for="option in options" :key="option.value" class="ml-2">
        <ly-radio
          :model-value="pendingOther ? SELECTION_OTHER_OPTION : singleSelection"
          :label="option.label"
          :value="option.value"
          :disabled="disabled"
          @update:model-value="selectRadio" />
      </div>
    </template>
    <input
      v-if="config.allowOther && showOther"
      v-model="otherValue"
      type="text"
      class="ml-2 w-full max-w-xs text-sm"
      :placeholder="t('time-series.labels.other_placeholder')"
      :disabled="disabled"
      @change="submitOther" />
  </div>
</template>
