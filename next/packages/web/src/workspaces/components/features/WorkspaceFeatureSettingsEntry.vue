<script setup lang="ts">
import { t } from '../../../i18n';
import { computed } from 'vue';
import {
  useWorkspaceFeatureStore,
  type FeatureSetting,
} from '../../stores/workspace-feature.store';

interface IProps {
  feature: FeatureSetting;
  hasSubFeatures?: boolean;
  isSelected?: boolean;
}

const workspaceFeatureStore = useWorkspaceFeatureStore();
const props = withDefaults(defineProps<IProps>(), {
  hasSubFeatures: false,
  isSelected: false,
});

defineEmits(['toggle']);

const isEnabled = computed({
  get: () => props.feature.enabled,
  set: (enabled: boolean) => workspaceFeatureStore.setFeatureEnabled(props.feature, enabled),
});

const isMainFeature = !props.feature.dependencies.length;

const padding = 'py-2 md:py-4';
</script>

<template>
  <tr
    :class="[
      { 'border-b border-divide last:border-0': !isSelected },
      { 'border-gray-60 dark:border-gray-700': !isMainFeature },
    ]">
    <th
      scope="row"
      :class="['p-0', { 'cursor-pointer': hasSubFeatures }]"
      @click="hasSubFeatures ? $emit('toggle', feature) : ''">
      <div
        :class="[
          `${padding} border-divide pl-2`,
          { 'border-gray-60 dark:border-gray-700': !isMainFeature },
        ]"
        :style="{ 'border-left-width': !isMainFeature ? '20px' : '0px' }">
        <div class="flex items-center">
          <div :class="{ 'cursor-pointer': hasSubFeatures }">
            {{ feature.title ? t(feature.title) : feature.id }}
          </div>
          <button v-if="hasSubFeatures" type="button">
            <ly-icon :name="isSelected ? 'caret-down' : 'caret-right'" />
          </button>
        </div>
        <ly-dimmed v-if="feature.description" class="text-xs" :text="feature.description" />
      </div>
    </th>
    <td :class="`w-4 ${padding}`">
      <div class="flex items-center"><ly-checkbox v-model="isEnabled" /></div>
    </td>
  </tr>
</template>

<style scoped></style>
