<script lang="ts" setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import {
  ContentEditModalEmits,
  getUserStrategyOptions,
  TagPicker,
  useContentUpsertModal,
  useWorkspaceStore,
  type ICreateContentInitOptions,
} from '@lyvely/web';
import { isTouchScreen, LyFormModel, LyModal, LySelect, LyTextarea, LyTextField } from '@lyvely/ui';
import { getCalendarPlanOptions } from '@lyvely/calendar-plan/web';
import { NumberDataPointConfigForm } from '@lyvely/time-series/web';
import type { HabitModel, HabitType } from '../../shared';

export interface IProps {
  modelValue: boolean;
  content?: HabitModel;
  type: string;
  initOptions?: ICreateContentInitOptions;
}

const props = defineProps<IProps>();
const emit = defineEmits(ContentEditModalEmits);

const { isCreate, showModal, model, validator, submit, status } = useContentUpsertModal<
  typeof HabitType
>(props, emit);
const { isMultiUserWorkspace } = storeToRefs(useWorkspaceStore());

const modalTitle = computed(() => (isCreate.value ? 'habits.create.title' : 'habits.edit.title'));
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
        <number-data-point-config-form v-model="model" :score="true" :timer="true" />
      </fieldset>
      <fieldset>
        <tag-picker v-model="model.tagNames" option-key="name" />
        <ly-textarea property="text" :rows="3" :maxlength="2500" />
      </fieldset>
    </ly-form-model>
  </ly-modal>
</template>
