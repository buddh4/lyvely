import { defineStore } from 'pinia';
import { RegistrationInput } from '@lyvely/core/shared';
import { createI18nValidator, useI18nStore } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';
import { useAuthClient, useUserRegistrationClient } from '@lyvely/legacy-interface';
import { useAuthStore } from '../../auth/stores/auth.store';
import { reactive, ref } from 'vue';
import { useVerifyRegistrationEmailStore } from './verify-email.store';

const RegistrationForm = RegistrationInput.extend({ passwordRepeat: RegistrationInput.shape.password }).refine(
  ({ password, passwordRepeat }) => password === passwordRepeat,
  { path: ['passwordRepeat'], message: 'validation.passwordMismatch' }
);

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
  const userRegistrationClient = useUserRegistrationClient();
  const verifyEmailStore = useVerifyRegistrationEmailStore();
  const model = ref(emptyRegistration());
  const validator = reactive(createI18nValidator(RegistrationForm, model.value));

  /** @returns `verify` if the email must be verified next, `signed-in` if the user is signed in, `false` on errors. */
  async function register(): Promise<'verify' | 'signed-in' | false> {
    if (!(await validator.validate())) return false;

    return loadingStatus(
      userRegistrationClient.register(
        RegistrationInput.parse({ ...model.value, locale: useI18nStore().locale, timezone: useI18nStore().timezone })
      ),
      status,
      validator as any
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
