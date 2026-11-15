<script lang="ts" setup>
import { computed } from 'vue';
import { uniqueId } from 'lodash-es';
import { translation } from '../../../i18n';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { storeToRefs } from 'pinia';
import { toUserInfo } from '../../stores/workspace.store';

export interface IProps {
  modelValue: Array<string> | undefined;
  inputId?: string;
  max?: number;
  label?: string;
}

const props = withDefaults(defineProps<IProps>(), {
  inputId: uniqueId('workspace-relation-picker'),
  label: translation('workspaces.ui.relations.picker.title'),
  max: 100,
});

const { workspace, isMultiUserWorkspace } = storeToRefs(useWorkspaceStore());

const options = computed(
  () =>
    workspace.value?.members.map((member) => ({
      key: member.uid,
      label: member.displayName,
      avatar: toUserInfo(member),
    })) || []
);

const emit = defineEmits(['update:modelValue']);

const model = computed({
  get: () => props.modelValue || [],
  set: (value: Array<string>) => emit('update:modelValue', value),
});
</script>

<template>
  <ly-picker
    v-if="isMultiUserWorkspace"
    v-model="model"
    :input-id="inputId"
    :max="max"
    :provider="options"
    :label="label"
    :add="true" />
</template>

<style scoped></style>
