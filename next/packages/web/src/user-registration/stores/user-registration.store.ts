import { defineStore } from 'pinia';
import { RegistrationInput } from '@lyvely/core/shared';
import { createI18nValidator, translate, useI18nStore } from '../../i18n';
import { getErrorReason, handleError, loadingStatus, Status, useStatus, v2 } from '../../core';
import { useAuthStore } from '../../auth/stores/auth.store';
import { reactive, ref } from 'vue';
import { useVerifyRegistrationEmailStore } from './verify-email.store';

const RegistrationForm = RegistrationInput.extend({
  passwordRepeat: RegistrationInput.shape.password,
}).refine(({ password, passwordRepeat }) => password === passwordRepeat, {
  path: ['passwordRepeat'],
  message: 'validation.passwordMismatch',
});

const emptyRegistration = () => ({
  displayName: '',
  email: '',
  password: '',
  passwordRepeat: '',
  remember: false,
  inviteToken: undefined as string | undefined,
});

export const useUserRegistrationStore = defineStore('user-registration', () => {
  const status = useStatus();
  const verifyEmailStore = useVerifyRegistrationEmailStore();
  const model = ref(emptyRegistration());
  const validator = reactive(createI18nValidator(RegistrationForm, model.value));

  /** @returns `verify` if the email must be verified next, `signed-in` if the user is signed in, `false` on errors. */
  async function register(): Promise<'verify' | 'signed-in' | false> {
    if (!(await validator.validate())) return false;

    const input = RegistrationInput.parse({
      ...model.value,
      locale: useI18nStore().locale,
      timezone: useI18nStore().timezone,
    });
    const result = await loadingStatus(
      v2().core.auth.register(input),
      status,
      validator,
      undefined,
      (e) => {
        if (getErrorReason(e) !== 'email_taken') return handleError(e, status, validator);
        status.setStatus(Status.ERROR);
        validator.setError('email', translate('user-registration.email.taken'));
      }
    );
    if (!result) return false;

    if (result.otp) {
      await verifyEmailStore.startVerificationOf(model.value.email, result.otp);
      return 'verify';
    }
    // Without a code to verify, e.g. when invited by mail, the server signs the user in right away.
    await useAuthStore().handleLogin();
    return 'signed-in';
  }

  function reset() {
    status.resetStatus();
    model.value = emptyRegistration();
    validator.setModel(model.value);
  }

  return {
    status,
    model,
    validator,
    register,
    reset,
  };
});
