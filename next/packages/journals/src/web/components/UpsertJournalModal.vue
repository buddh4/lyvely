<script lang="ts" setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import {
  ContentEditModalEmits,
  getUserStrategyOptions,
  t,
  TagPicker,
  useContentUpsertModal,
  useWorkspaceStore,
  type ICreateContentInitOptions,
} from '@lyvely/web';
import {
  isTouchScreen,
  LyButton,
  LyFormModel,
  LyModal,
  LySelect,
  LyTextarea,
  LyTextField,
} from '@lyvely/ui';
import { getCalendarPlanOptions } from '@lyvely/calendar-plan/web';
import { NumberDataPointConfigForm, SelectionDataPointConfigForm } from '@lyvely/time-series/web';
import { INPUT_TYPES, type DataPointValueType } from '@lyvely/time-series/shared';
import type { JournalModel, JournalType } from '../../shared';

export interface IProps {
  modelValue: boolean;
  content?: JournalModel;
  type: string;
  initOptions?: ICreateContentInitOptions;
}

const props = defineProps<IProps>();
const emit = defineEmits(ContentEditModalEmits);

const { isCreate, showModal, model, validator, submit, status } = useContentUpsertModal<
  typeof JournalType
>(props, emit);
const { isMultiUserWorkspace } = storeToRefs(useWorkspaceStore());

const modalTitle = computed(() =>
  isCreate.value ? 'journals.create.title' : 'journals.edit.title'
);

/** Numbers and timers share a form; the timer is one of its input types. */
const valueTypes: DataPointValueType[] = ['number', 'text', 'selection'];
const isNumeric = computed(
  () => model.value.valueType === 'number' || model.value.valueType === 'timer'
);

function setValueType(valueType: DataPointValueType) {
  model.value.valueType = valueType;
  model.value.inputType = INPUT_TYPES[valueType][0];
}
</script>

<template>
  <ly-modal v-model="showModal" :title="modalTitle" @submit="submit" @cancel="$emit('cancel')">
    <template #preHeader><slot name="navigation"></slot></template>
    <ly-form-model
      v-model="model"
      :validator="validator"
      :status="status"
      label-key="common.fields">
      <fieldset>
        <ly-text-field
          property="title"
          :required="true"
          :autofocus="isCreate || !isTouchScreen()"
          :auto-validation="false" />
      </fieldset>
      <fieldset>
        <div :class="isMultiUserWorkspace ? 'grid grid-cols-2 gap-2' : ''">
          <ly-select
            property="interval"
            type="number"
            :required="true"
            :options="getCalendarPlanOptions()" />
          <ly-select
            v-if="isMultiUserWorkspace"
            property="userStrategy"
            type="number"
            :required="true"
            :options="getUserStrategyOptions()" />
        </div>
      </fieldset>
      <fieldset>
        <div class="flex flex-col gap-2">
          <div class="flex items-stretch justify-between gap-2">
            <ly-button
              v-for="valueType in valueTypes"
              :key="valueType"
              class="secondary outlined w-full text-xs"
              :active="valueType === 'number' ? isNumeric : model.valueType === valueType"
              @click="setValueType(valueType)">
              {{ t(`time-series.value_types.${valueType}`) }}
            </ly-button>
          </div>
          <number-data-point-config-form v-if="isNumeric" v-model="model" :timer="true" />
          <selection-data-point-config-form
            v-else-if="model.valueType === 'selection'"
            v-model="model" />
        </div>
      </fieldset>
      <fieldset>
        <tag-picker v-model="model.tagNames" option-key="name" />
        <ly-textarea property="text" :rows="3" :maxlength="2500" />
      </fieldset>
    </ly-form-model>
  </ly-modal>
</template>
