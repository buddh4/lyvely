import { defineStore } from 'pinia';
import { ref } from 'vue';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { useGlobalDialogStore, v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';

type WorkspaceSettings = Awaited<
  ReturnType<ReturnType<typeof v2>['core']['workspaces']['settings']>
>;
export type FeatureSetting = WorkspaceSettings['features'][number];

export const useWorkspaceFeatureStore = defineStore('workspace-feature-store', () => {
  const features = ref<FeatureSetting[]>([]);

  function isFeatureEnabled(featureId: string): boolean {
    return !!useWorkspaceStore().workspace?.features.includes(featureId);
  }

  function isFeaturesEnabled(featureIds: string | string[]): boolean {
    return (Array.isArray(featureIds) ? featureIds : [featureIds]).every(isFeatureEnabled);
  }

  async function load() {
    const workspaceStore = useWorkspaceStore();
    if (!workspaceStore.hasPermission(WorkspaceSettingsManagePermission)) return;
    features.value = (
      await v2().core.workspaces.settings({ wid: workspaceStore.workspace!.id })
    ).features;
  }

  async function setFeatureEnabled(feature: FeatureSetting, enabled: boolean) {
    const workspace = useWorkspaceStore().workspace!;
    try {
      await v2().core.workspaces.setFeature({ wid: workspace.id, feature: feature.id, enabled });
      // Dependencies decide which features end up enabled, so the server's answer replaces the local state.
      workspace.features = (await v2().core.workspaces.get({ wid: workspace.id })).features;
      await load();
    } catch (e) {
      console.error(e);
      useGlobalDialogStore().showUnknownError();
    }
  }

  return { features, isFeatureEnabled, isFeaturesEnabled, load, setFeatureEnabled };
});
