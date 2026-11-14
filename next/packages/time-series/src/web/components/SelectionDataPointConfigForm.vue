<script lang="ts" setup>
import { ref } from 'vue';
import { LyButton, LyCheckbox, LyIcon, LyTextField } from '@lyvely/ui';
import { t } from '@lyvely/web';
import type { DataPointInputType, TimeSeriesSettings } from '../../shared';

interface IProps {
  modelValue: Partial<TimeSeriesSettings>;
}

const props = defineProps<IProps>();
const newOption = ref('');
const inputTypes: DataPointInputType[] = ['checkbox', 'radio', 'dropdown'];

function addOption() {
  const option = newOption.value.trim();
  const options = (props.modelValue.options ??= []);
  if (option && !options.includes(option)) options.push(option);
  newOption.value = '';
}

function removeOption(option: string) {
  props.modelValue.options = (props.modelValue.options ?? []).filter((o) => o !== option);
}

function setInputType(inputType: DataPointInputType) {
  props.modelValue.inputType = inputType;
  if (inputType === 'dropdown') props.modelValue.allowOther = false;
}
</script>

<template>
  <div class="flex flex-col gap-2 rounded border border-divide bg-highlight p-3 dark:bg-main">
    <div class="flex items-stretch justify-between gap-2">
      <ly-button
        v-for="inputType in inputTypes"
        :key="inputType"
        class="secondary outlined w-full text-xs"
        :active="modelValue.inputType === inputType"
        @click="setInputType(inputType)">
        {{ t(`time-series.input_types.${inputType}`) }}
      </ly-button>
    </div>

    <div class="flex flex-row items-stretch gap-0.5">
      <ly-text-field
        v-model="newOption"
        class="mb-0 grow"
        input-class="attachment-r"
        label="time-series.labels.add_option"
        @keydown.enter.prevent="addOption" />
      <ly-button class="primary w-12 rounded-r" @click="addOption">+</ly-button>
    </div>
    <div v-for="option in modelValue.options" :key="option" class="flex">
      <div class="grow rounded-l border border-divide bg-highlight p-2">{{ option }}</div>
      <ly-button class="danger w-12 rounded-r" @click="removeOption(option)">
        <ly-icon name="delete" />
      </ly-button>
    </div>

    <div v-if="modelValue.inputType !== 'dropdown'" class="text-xs">
      <ly-checkbox property="allowOther" label="time-series.labels.allowOther" />
    </div>
  </div>
</template>
