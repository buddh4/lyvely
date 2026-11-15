import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getFallbackLocale } from '../../i18n';
import { useAuthStore } from '../../auth';
import { useGlobalDialogStore, v2 } from '../../core';

export const useSetAccountLanguageStore = defineStore('set-account-language', () => {
  const authStore = useAuthStore();
  const showSetLanguageModal = ref(false);

  const updateLocale = ref(authStore.user!.locale?.toLowerCase() || getFallbackLocale());

  function resetUpdateLocale() {
    updateLocale.value = authStore.user!.locale?.toLowerCase() || getFallbackLocale();
  }

  async function setLanguage() {
    if (authStore.user!.locale === updateLocale.value) {
      showSetLanguageModal.value = false;
      return;
    }

    try {
      await v2().core.account.update({ locale: updateLocale.value });
      // Currently we need to reload, since we do not know of all locale files to load.
      location.reload();
    } catch (e) {
      showError();
    }
  }

  function showError() {
    showSetLanguageModal.value = false;
    useGlobalDialogStore().showUnknownError();
  }

  return {
    updateLocale,
    resetUpdateLocale,
    showSetLanguageModal,
    setLanguage,
  };
});
