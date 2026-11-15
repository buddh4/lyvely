import { defineStore, storeToRefs } from 'pinia';
import { useAuthStore } from '../../auth';
import { useCalendarPreferences } from '../../common';
import { v2 } from '../../core';
import { useI18nStore } from '../../i18n';

export const useAccountCalendarPreferencesStore = defineStore(
  'account-calendar-preferences',
  () => {
    const { locale } = storeToRefs(useI18nStore());
    return useCalendarPreferences({
      locale,
      getPreferences: () => useAuthStore().getSetting('calendar'),
      save: async (calendar) => {
        const { settings } = await v2().core.account.update({ calendar });
        useAuthStore().user!.settings = settings;
      },
    });
  }
);
