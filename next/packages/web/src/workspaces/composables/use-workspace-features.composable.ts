import { computed } from 'vue';
import { useWorkspaceFeatureStore } from '../stores';

/**
 * Composable for reactive feature switches.
 *
 * @param features
 */
export const useWorkspaceFeatures = (...features: Array<string>) => {
  const workspaceFeatureStore = useWorkspaceFeatureStore();
  const isEnabled = computed(() =>
    features.reduce(
      (result, featureId) => result && workspaceFeatureStore.isFeatureEnabled(featureId),
      true
    )
  );

  return { isEnabled };
};
