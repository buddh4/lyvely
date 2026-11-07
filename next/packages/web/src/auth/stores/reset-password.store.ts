import { defineStore } from 'pinia';
import { ref } from 'vue';
import { ResetPasswordInput } from '@lyvely/core/shared';
import { v2 } from '@lyvely/legacy-interface';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus } from '../../core';
import { PATH_LOGIN } from '../auth.constants';

type ResetPasswordStage = 'init' | 'sent' | 'reset';

const ResetPasswordForm = ResetPasswordInput.extend({ passwordRepeat: ResetPasswordInput.shape.password }).refine(
  ({ password, passwordRepeat }) => password === passwordRepeat,
  { path: ['passwordRepeat'], message: 'validation.passwordMismatch' }
);

const emptyForm = () => ({ token: '', password: '', passwordRepeat: '' });

export const useResetPasswordStore = defineStore('reset-password', () => {
  const status = useStatus();
  const stage = ref<ResetPasswordStage>('init');

  const model = ref(emptyForm());
  const validator = ref(
    createI18nValidator(ResetPasswordForm, model.value, { labelKey: 'auth.reset_password.fields' })
  );

  function reset() {
    setStage('init');
    status.resetStatus();
    model.value = emptyForm();
    validator.value.setModel(model.value);
  }

  async function resetPassword() {
    if (!(await validator.value.validate())) return;

    const { token, password } = model.value;
    return loadingStatus(v2().core.auth.resetPassword({ token, password }), status)
      .then(() => ({ path: PATH_LOGIN }))
      .catch((e) => {
        if (e?.data?.reason !== 'invalid_token') throw e;
        status.setError('auth.reset_password.invalid_link');
        return undefined;
      });
  }

  function setStage(s: ResetPasswordStage) {
    stage.value = s;
  }

  function setToken(t: string) {
    model.value.token = t;
    if (t && t.length) {
      setStage('reset');
    }
  }

  return {
    status,
    model,
    validator,
    stage,
    resetPassword,
    setStage,
    setToken,
    reset,
  };
});
