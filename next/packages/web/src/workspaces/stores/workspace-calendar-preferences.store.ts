import { defineStore, storeToRefs } from 'pinia';
import { useCalendarPreferences } from '../../common';
import { useWorkspaceStore } from './workspace.store';
import { useProfilesClient } from '@lyvely/legacy-interface';

export const useWorkspaceCalendarPreferencesStore = defineStore(
  'workspace-calendar-preferences',
  () => {
    const workspaceStore = useWorkspaceStore();
    const { locale } = storeToRefs(workspaceStore);
    return useCalendarPreferences({
      locale,
      client: useProfilesClient(),
      getPreferences: () => workspaceStore.getSetting('calendar'),
      setSettings: (settings: any) => {
        workspaceStore.workspace!.settings = settings;
      },
    });
  }
);
