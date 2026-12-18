<script lang="ts" setup>
import { computed } from 'vue';
import {
  TagPicker,
  ContentEditModalEmits,
  useContentUpsertModal,
  type ICreateContentInitOptions,
} from '@lyvely/web';
import { isTouchScreen, LyModal, LyFormModel, LyTextField, LyTextarea, LySelect } from '@lyvely/ui';
import { getCalendarPlanOptions } from '@lyvely/calendar-plan/web';
import type { MilestoneModel, MilestoneType } from '../../shared';

export interface IProps {
  modelValue: boolean;
  content?: MilestoneModel;
  type: string;
  initOptions?: ICreateContentInitOptions;
}

const props = defineProps<IProps>();
const emit = defineEmits(ContentEditModalEmits);

const { showModal, isCreate, model, validator, submit, status } = useContentUpsertModal<
  typeof MilestoneType
>(props, emit);

const modalTitle = computed(() =>
  isCreate.value ? `milestones.create.title` : `milestones.edit.title`
);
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
        <ly-select
          property="interval"
          type="number"
          label="common.fields.interval_plural"
          :required="true"
          :options="getCalendarPlanOptions('plural')" />
      </fieldset>
      <fieldset>
        <tag-picker v-model="model.tagNames" option-key="name" />
      </fieldset>
      <fieldset>
        <ly-textarea property="text" :rows="4" :maxlength="2000" />
      </fieldset>
    </ly-form-model>
  </ly-modal>
</template>
