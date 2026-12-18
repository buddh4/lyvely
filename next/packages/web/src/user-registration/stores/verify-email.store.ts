import { defineStore } from 'pinia';
import { reactive, ref } from 'vue';
import { z } from 'zod';
import { VerifyEmailInput } from '@lyvely/core/shared';
import { addMilliSeconds } from '@lyvely/dates';
import { getFieldErrors, isRpcError, v2 } from '../../core';
import { createI18nValidator } from '../../i18n';
import { useAuthStore } from '../../auth/stores/auth.store';

/** State of the code that was mailed, see the server's `otpInfo`. */
export type OtpInfo = Awaited<
  ReturnType<ReturnType<typeof v2>['core']['auth']['resendVerification']>
>;

const VerifyEmailForm = z.object({ code: VerifyEmailInput.shape.code });

/** Verifies the email of a new account with the mailed code, which signs the user in. */
export const useVerifyRegistrationEmailStore = defineStore('verify-user-registration-email', () => {
  const email = ref('');
  const model = ref({ code: '' });
  const validator = reactive(
    createI18nValidator(VerifyEmailForm, model.value, { labelKey: 'otp.fields' })
  );
  const otpInfo = ref<OtpInfo>();
  const attempts = ref(0);
  const errorMsg = ref<string>();

  const hasAttemptsLeft = () => !otpInfo.value || attempts.value < otpInfo.value.maxAttempts;
  const isExpired = () =>
    !!otpInfo.value &&
    addMilliSeconds(new Date(otpInfo.value.issuedAt), otpInfo.value.expiresIn) < new Date();

  /** Whether a new code must be sent before trying again. */
  const requiresRefresh = () => !hasAttemptsLeft() || isExpired();

  /** Starts with the code the registration sent, or sends a new one. */
  async function startVerificationOf(address: string, otp?: OtpInfo) {
    email.value = address;
    if (otp) {
      softReset();
      otpInfo.value = otp;
    } else {
      await resendOtp();
    }
  }

  async function verifyEmail() {
    try {
      if (!(await validate())) return false;
      errorMsg.value = undefined;
      attempts.value++;
      await v2().core.auth.verifyEmail({ email: email.value, code: model.value.code });
      await useAuthStore().handleLogin();
      reset();
      return true;
    } catch (e) {
      handleError(e);
      return false;
    }
  }

  async function validate() {
    if (!(await validator.validate())) {
      errorMsg.value = validator.getError('code');
      return false;
    }
    if (!hasAttemptsLeft()) {
      errorMsg.value = 'otp.errors.maxAttempts';
      return false;
    }
    if (isExpired()) {
      errorMsg.value = 'otp.errors.expired';
      return false;
    }
    return true;
  }

  async function resendOtp() {
    try {
      softReset();
      otpInfo.value = await v2().core.auth.resendVerification({ email: email.value });
    } catch (e) {
      handleError(e);
    }
  }

  function handleError(e: unknown) {
    if (isRpcError(e, 'UNAUTHORIZED') || getFieldErrors(e)) {
      errorMsg.value = !hasAttemptsLeft()
        ? 'otp.errors.maxAttempts'
        : isExpired()
          ? 'otp.errors.expired'
          : 'otp.errors.invalid';
    } else {
      errorMsg.value = 'error.unknown';
    }
  }

  function softReset() {
    model.value.code = '';
    validator.reset();
    otpInfo.value = undefined;
    attempts.value = 0;
    errorMsg.value = undefined;
  }

  function reset() {
    softReset();
    email.value = '';
  }

  return {
    email,
    model,
    validator,
    otpInfo,
    errorMsg,
    requiresRefresh,
    startVerificationOf,
    verifyEmail,
    resendOtp,
    reset,
  };
});
