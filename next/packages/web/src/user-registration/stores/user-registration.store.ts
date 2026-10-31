import { defineStore } from 'pinia';
import { I18nModelValidator, useI18nStore } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';
import { UserRegistration, useAuthClient, useUserRegistrationClient } from '@lyvely-next/legacy-interface';
import { useAuthStore } from '../../auth/stores/auth.store';
import { reactive, ref } from 'vue';
import { useVerifyRegistrationEmailStore } from './verify-email.store';

export const useUserRegistrationStore = defineStore('user-registration', () => {
  const status = useStatus();
  const userRegistrationClient = useUserRegistrationClient();
  const verifyEmailStore = useVerifyRegistrationEmailStore();
  const model = ref(new UserRegistration());
  const validator = reactive(new I18nModelValidator<UserRegistration>(model.value));

  /** @returns `verify` if the email must be verified next, `signed-in` if the user is signed in, `false` on errors. */
  async function register(): Promise<'verify' | 'signed-in' | false> {
    model.value.locale = useI18nStore().locale;
    model.value.timezone = useI18nStore().timezone;

    if (!(await this.validator.validate())) return false;

    return loadingStatus(
      userRegistrationClient.register(model.value),
      status,
      validator as I18nModelValidator<UserRegistration>
    )
      .then(async (otp) => {
        if (otp) {
          verifyEmailStore.startVerificationOf(model.value.email, otp);
          return 'verify' as const;
        }
        // v2 signs new users in right away.
        const { user, token_expiration } = await useAuthClient().loadUser();
        await useAuthStore().handleLogin({ user, vid: user.id, token_expiration });
        return 'signed-in' as const;
      })
      .catch(() => false as const);
  }

  async function validateUsername() {
    const isValid = await validator.validateField('username');
    if (!isValid) return;
    await userRegistrationClient.checkUsername({ value: model.value.username });
    validator.deleteError('username');
  }

  async function validateEmail() {
    const isValid = await validator.validateField('email');
    if (!isValid) return;
    await userRegistrationClient.checkUserEmail({ value: model.value.email });
    validator.deleteError('email');
  }

  function reset() {
    status.resetStatus();
    model.value = new UserRegistration();
    validator.setModel(model.value);
  }

  return {
    status,
    model,
    validator,
    register,
    reset,
    validateUsername,
    validateEmail,
  };
});
