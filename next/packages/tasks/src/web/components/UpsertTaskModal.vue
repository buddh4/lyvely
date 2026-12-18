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
import {
  isTouchScreen,
  LyFormModel,
  LyModal,
  LyNumberField,
  LySelect,
  LyTextarea,
  LyTextField,
} from '@lyvely/ui';
import { getCalendarPlanOptions } from '@lyvely/calendar-plan/web';
import type { TaskModel, TaskType } from '../../shared';

export interface IProps {
  modelValue: boolean;
  content?: TaskModel;
  type: string;
  initOptions?: ICreateContentInitOptions;
}

const props = defineProps<IProps>();
const emit = defineEmits(ContentEditModalEmits);

const { showModal, isCreate, model, validator, submit, status } = useContentUpsertModal<
  typeof TaskType
>(props, emit);
const { isMultiUserWorkspace } = storeToRefs(useWorkspaceStore());

const modalTitle = computed(() => (isCreate.value ? 'tasks.create.title' : 'tasks.edit.title'));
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
        <ly-textarea property="text" :rows="3" :maxlength="2000" />
      </fieldset>
      <fieldset>
        <div class="grid grid-flow-row grid-cols-2 gap-2">
          <ly-select
            property="interval"
            type="number"
            label="common.fields.interval_plural"
            :required="true"
            :options="getCalendarPlanOptions('plural')" />
          <ly-number-field property="score" :mb="0" :steps="2" :max="100" :min="-100" />
        </div>
      </fieldset>
      <fieldset v-if="isMultiUserWorkspace">
        <ly-select
          property="userStrategy"
          type="number"
          :required="true"
          :options="getUserStrategyOptions()" />
      </fieldset>
      <fieldset>
        <tag-picker v-model="model.tagNames" option-key="name" />
      </fieldset>
    </ly-form-model>
  </ly-modal>
</template>
