import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useI18nStore } from '../../i18n';
import { useAuthStore } from '../../auth';
import { useGlobalDialogStore, v2 } from '../../core';
import { getTimezone } from '@lyvely/dates';

export const useSetAccountTimezoneStore = defineStore('set-account-timezone', () => {
  const authStore = useAuthStore();
  const showSetTimezoneModal = ref(false);

  const updateTimezone = ref(authStore.user!.timezone);

  function resetUpdateTimezone() {
    updateTimezone.value = authStore.user!.timezone || getTimezone();
  }

  async function setTimezone() {
    if (authStore.user!.timezone === updateTimezone.value) {
      showSetTimezoneModal.value = false;
      return;
    }

    const timezone = updateTimezone.value;
    if (!timezone) return showError();

    try {
      await v2().core.account.update({ timezone });
      authStore.user!.timezone = timezone;
      useI18nStore().setTimezone(timezone);
      showSetTimezoneModal.value = false;
    } catch (e) {
      showError();
    }
  }

  function showError() {
    showSetTimezoneModal.value = false;
    useGlobalDialogStore().showUnknownError();
  }

  return {
    updateTimezone,
    resetUpdateTimezone,
    showSetTimezoneModal,
    setTimezone,
  };
});
