<script lang="ts" setup>
import { useVerifyRegistrationEmailStore } from '../stores';
import { storeToRefs } from 'pinia';
import { onUnmounted } from 'vue';
import OtpInput from '../../user-account/components/OtpInput.vue';
import { LyCenteredPanel } from '@lyvely/ui';

const verifyEmailStore = useVerifyRegistrationEmailStore();
const { email, model, errorMsg, validator } = storeToRefs(verifyEmailStore);
const { resendOtp, requiresRefresh } = verifyEmailStore;

if (!email.value) {
  document.location = '/';
}

function verifyEmail() {
  verifyEmailStore.verifyEmail().then((success) => {
    if (success) {
      document.location = '/?help=1';
    }
  });
}

onUnmounted(verifyEmailStore.reset);
</script>

<template>
  <ly-centered-panel title="user-registration.verify_email.title">
    <template #body>
      <otp-input
        v-model="model.code"
        :has-error="!!validator.getError('code') || !!errorMsg"
        :subject="email" />
      <ly-alert type="danger" :text="errorMsg" />
    </template>

    <template #footer>
      <div class="flex justify-center space-x-1">
        <ly-button class="secondary" data-id="btn-resend" text="common.resend" @click="resendOtp" />
        <ly-button
          v-if="!requiresRefresh()"
          data-id="btn-submit"
          class="primary"
          text="common.submit"
          @click="verifyEmail" />
      </div>
    </template>
  </ly-centered-panel>
</template>

<style scoped></style>
