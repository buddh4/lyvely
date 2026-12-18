<script lang="ts" setup>
import { t } from '../../i18n';
import { useWorkspaceFeatureStore, type FeatureSetting } from '../stores/workspace-feature.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import WorkspaceFeatureSettingsEntry from '../components/features/WorkspaceFeatureSettingsEntry.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { LyListPageSection } from '@lyvely/ui';

const featureStore = useWorkspaceFeatureStore();
const { features: allFeatures } = storeToRefs(featureStore);
onMounted(featureStore.load);
// Changes of the workspace, e.g. by another admin, change its feature settings.
watch(() => useWorkspaceStore().revision, featureStore.load);

const selectedMainFeature = ref<string>();
const displayFeatures = computed(() =>
  allFeatures.value.filter(
    ({ dependencies }) =>
      !dependencies.length || dependencies.includes(selectedMainFeature.value ?? '')
  )
);

const toggleSelectedFeature = (feature: FeatureSetting) => {
  selectedMainFeature.value = selectedMainFeature.value === feature.id ? undefined : feature.id;
};

const hasSub = (feature: FeatureSetting) => {
  return allFeatures.value.some(({ dependencies }) => dependencies.includes(feature.id));
};

const showInfo = ref(false);
</script>

<template>
  <ly-list-page title="workspaces.settings.features.headline" aria-label="tags.view.aria.title">
    <template #header-right>
      <ly-button @click="showInfo = !showInfo">
        <ly-icon name="info" class="info" />
      </ly-button>
    </template>
    <ly-list-page-section v-if="showInfo" class="bg-blue-100 dark:bg-blue-500">
      <p class="text-sm">
        {{ t('workspaces.settings.features.info') }}
      </p>
    </ly-list-page-section>
    <ly-list-page-section>
      <ly-responsive>
        <ly-table class="border-collapse">
          <template #body>
            <workspace-feature-settings-entry
              v-for="feature in displayFeatures"
              :key="feature.id"
              :feature="feature"
              :has-sub-features="hasSub(feature)"
              :is-selected="feature.id === selectedMainFeature"
              @toggle="toggleSelectedFeature" />
          </template>
        </ly-table>
      </ly-responsive>
    </ly-list-page-section>
  </ly-list-page>
</template>

<style scoped></style>
