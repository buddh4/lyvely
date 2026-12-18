import { defineStore, storeToRefs } from 'pinia';
import { useCalendarPreferences } from '../../common';
import { v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';

export const useWorkspaceCalendarPreferencesStore = defineStore(
  'workspace-calendar-preferences',
  () => {
    const workspaceStore = useWorkspaceStore();
    const { locale } = storeToRefs(workspaceStore);
    return useCalendarPreferences({
      locale,
      getPreferences: () => workspaceStore.getSetting('calendar'),
      save: async (preferences) => {
        const workspace = workspaceStore.workspace!;
        const calendar = await v2().core.workspaces.setCalendarPreferences({
          wid: workspace.id,
          ...preferences,
        });
        workspace.calendar = calendar;
      },
    });
  }
);
