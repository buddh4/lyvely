import { computed } from 'vue';
import { useAppConfigStore } from '../../app-config/app-config.store';

/**
 * Composable for reactive switches of global features, by the ids of the enabled global features in the app config.
 * Within a workspace, `useWorkspaceFeatures` covers global features as well.
 *
 * @param features
 */
export const useGlobalFeatures = (...features: Array<string>) => {
  const appConfigStore = useAppConfigStore();
  const isEnabled = computed(() => {
    const enabled = appConfigStore.get('features', []);
    return features.every((featureId) => enabled.includes(featureId));
  });

  return { isEnabled };
};
