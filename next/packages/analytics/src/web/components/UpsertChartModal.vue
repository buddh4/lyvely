<script lang="ts" setup>
import { computed } from 'vue';
import {
  ContentEditModalEmits,
  TagPicker,
  useContentUpsertModal,
  type ICreateContentInitOptions,
} from '@lyvely/web';
import { isTouchScreen, LyFormModel, LyModal, LyTextarea, LyTextField } from '@lyvely/ui';
import type { ChartModel, ChartType } from '../../shared';
import ChartSeriesEditor from './ChartSeriesEditor.vue';

export interface IProps {
  modelValue: boolean;
  content?: ChartModel;
  type: string;
  initOptions?: ICreateContentInitOptions;
}

const props = defineProps<IProps>();
const emit = defineEmits(ContentEditModalEmits);

const { isCreate, showModal, model, validator, submit, status } = useContentUpsertModal<
  typeof ChartType
>(props, emit);
const modalTitle = computed(() =>
  isCreate.value ? 'analytics.create.title' : 'analytics.edit.title'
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
      </fieldset>
      <fieldset>
        <chart-series-editor v-model="model.series" />
      </fieldset>
      <fieldset>
        <tag-picker v-model="model.tagNames" option-key="name" />
        <ly-textarea property="text" :rows="3" :maxlength="2500" />
      </fieldset>
    </ly-form-model>
  </ly-modal>
</template>
