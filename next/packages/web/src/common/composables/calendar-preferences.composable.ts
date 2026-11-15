import type { CalendarPreferences } from '@lyvely/core/shared';
import { getDefaultCalendarPreferences, ICalendarPreferences } from '@lyvely/dates';
import { ref, ComputedRef, Ref, watch } from 'vue';
import { loadingStatus, useGlobalDialogStore, useStatus } from '../../core';
import { getFallbackLocale } from '../../i18n';

interface ICalendarPreferencesOptions {
  locale: Ref<string | undefined> | ComputedRef<string | undefined>;
  getPreferences(): ICalendarPreferences | undefined;
  /** Saves the changed preference and updates the local state. */
  save(preferences: CalendarPreferences): Promise<void>;
}
export const useCalendarPreferences = (options: ICalendarPreferencesOptions) => {
  const { locale, getPreferences, save } = options;
  let defaults = getDefaultCalendarPreferences(locale.value || getFallbackLocale());

  watch(locale, () => {
    defaults = getDefaultCalendarPreferences(locale.value || getFallbackLocale());
  });

  const showWeekStartModal = ref(false);
  const showYearStartModal = ref(false);

  const weekStart = ref(getPreferences()?.weekStart ?? defaults.weekStart);
  const yearStart = ref(getPreferences()?.yearStart ?? defaults.yearStart);

  const status = useStatus();

  function reset() {
    weekStart.value = getPreferences()?.weekStart ?? defaults.weekStart;
    yearStart.value = getPreferences()?.yearStart ?? defaults.yearStart;
    showWeekStartModal.value = false;
    showYearStartModal.value = false;
  }

  async function setWeekStart() {
    return sendPreferences({ weekStart: weekStart.value });
  }

  async function setYearStart() {
    return sendPreferences({ yearStart: yearStart.value });
  }

  async function sendPreferences(preferences: CalendarPreferences) {
    try {
      await loadingStatus(() => save(preferences), status);
    } catch (e) {
      showError();
    } finally {
      reset();
    }
  }

  function showError() {
    showWeekStartModal.value = false;
    showYearStartModal.value = false;
    useGlobalDialogStore().showUnknownError();
  }

  return {
    weekStart,
    yearStart,
    reset,
    status,
    showWeekStartModal,
    showYearStartModal,
    setWeekStart,
    setYearStart,
  };
};
