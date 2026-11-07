import { defineStore } from 'pinia';
import { ref } from 'vue';
import { SendPasswordResetInput } from '@lyvely/core/shared';
import { v2 } from '@lyvely/legacy-interface';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';
import { useResetPasswordStore } from './reset-password.store';

export const useSendResetPasswordMailStore = defineStore('send-reset-password-mail', () => {
  const status = useStatus();
  const resetPasswordStore = useResetPasswordStore();

  const model = ref({ email: '' });
  const validator = ref(
    createI18nValidator(SendPasswordResetInput, model.value, { labelKey: 'auth.reset_password.fields' })
  );

  function setEmail(email: string) {
    model.value.email = email;
  }

  function reset() {
    status.resetStatus();
    resetPasswordStore.reset();
    model.value = { email: '' };
    validator.value.setModel(model.value);
  }

  async function sendResetPasswordMail() {
    if (!(await validator.value.validate())) return;
    return loadingStatus(v2().core.auth.sendPasswordReset(SendPasswordResetInput.parse(model.value)), status)
      .then(() => resetPasswordStore.setStage('sent'))
      .catch((e) => console.log(e));
  }

  return {
    status,
    model,
    validator,
    reset,
    setEmail,
    sendResetPasswordMail,
  };
});
