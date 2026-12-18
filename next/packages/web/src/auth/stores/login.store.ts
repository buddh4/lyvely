import { defineStore } from 'pinia';
import { LoginInput } from '@lyvely/core/shared';
import { createI18nValidator } from '../../i18n';
import {
  getErrorReason,
  getFieldErrors,
  isRpcError,
  loadingStatus,
  useStatus,
  v2,
} from '../../core';
import { reactive, ref } from 'vue';
import { RouteLocationRaw } from 'vue-router';
import { useAuthStore } from './auth.store';
import { useVerifyRegistrationEmailStore } from '../../user-registration/stores';

const emptyLogin = () => ({ email: '', password: '', remember: false });

export const useLoginStore = defineStore('user-login', () => {
  const status = useStatus();
  const authStore = useAuthStore();
  const loginModel = ref(emptyLogin());
  const stage = ref<'email' | 'password'>('email');
  const validator = reactive(createI18nValidator(LoginInput, loginModel.value));

  async function login(): Promise<RouteLocationRaw | false> {
    if (!(await validator.validate())) return false;

    return loadingStatus(v2().core.auth.login(LoginInput.parse(loginModel.value)), status)
      .then(() => authStore.handleLogin())
      .then(() => ({ path: '/' }))
      .catch(handleLoginError);
  }

  function reset() {
    loginModel.value = emptyLogin();
    stage.value = 'email';
    validator.setModel(loginModel.value);
    status.resetStatus();
  }

  const handleLoginError = async (err: any) => {
    if (getErrorReason(err) !== 'email_not_verified') {
      // Input the server rejects, e.g. a malformed email, can't belong to an account either.
      if (isRpcError(err, 'UNAUTHORIZED') || getFieldErrors(err)) {
        status.setError('auth.login.errors.invalid_input');
      }
      return false;
    }

    // This may happen if the user intercepts the registration process
    useVerifyRegistrationEmailStore().startVerificationOf(loginModel.value.email);

    return { name: 'VerifyEmail' };
  };

  return {
    status,
    login,
    reset,
    stage,
    loginModel,
    validator,
  };
});
