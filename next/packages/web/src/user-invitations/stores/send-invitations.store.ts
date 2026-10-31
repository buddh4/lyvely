import { defineStore } from 'pinia';
import { loadingStatus, useStatus } from '../../core';
import { ref } from 'vue';
import { isValidEmail } from '@lyvely-next/legacy-common';
import { InvitationRequest, MailInvite, useUserInvitationsClient } from '@lyvely-next/legacy-interface';

type InviteStages = 'users' | 'profile' | 'loading' | 'success';

export const useSendInviteUsersStore = defineStore('send-invitations', () => {
  const status = useStatus();
  const showModal = ref(false);
  const emails = ref<string[]>([]);
  const emailInput = ref('');
  const stage = ref<InviteStages>('users');
  const profileId = ref<string | null>(null);
  const userInvitationsClient = useUserInvitationsClient();

  function addEmails() {
    const emailsArr = emailInput.value
      .split(',')
      .map((email) => email.trim())
      .filter((email) => email?.length && !emails.value.includes(email));
    const invalidEmailsArr = emailsArr.filter((email) => !isValidEmail(email));
    const validEmailsArr = emailsArr.filter(isValidEmail);

    if (validEmailsArr.length) {
      emails.value.push(...validEmailsArr);
    }

    emailInput.value = invalidEmailsArr.length ? invalidEmailsArr.join(', ') : '';

    if (invalidEmailsArr.length) {
      status.setError('invitations.errors.email-invalid');
    } else {
      status.resetStatus();
    }
  }

  function removeEmail(emailToDelete: string) {
    emails.value = emails.value.filter((email) => email !== emailToDelete);
  }

  async function submit() {
    if (emailInput.value) addEmails();
    if (!emails.value.length || status.isStatusError()) return;
    if (stage.value === 'users') {
      return submitUserSelection().then(() => {
        stage.value = 'success';
      });
    } else if (stage.value === 'profile') {
      // TODO: Implement?
    }
  }

  function submitUserSelection() {
    if (validateUserSelection()) {
      stage.value = 'loading';
      return loadingStatus(
        userInvitationsClient.sendInvitations(
          new InvitationRequest({
            invites: emails.value.map((email) => new MailInvite({ email })),
            pid: profileId.value || undefined,
          })
        ),
        status
      ).then(() => stage.value === 'success');
    }
    return Promise.resolve();
  }

  function validateUserSelection() {
    if (!emails.value.length) {
      status.setError('profile.invite.email-empty');
      return false;
    }
    return true;
  }

  function reset() {
    emails.value = [];
    emailInput.value = '';
    stage.value = 'users';
    showModal.value = false;
    status.resetStatus();
    profileId.value = null;
  }

  function openModal(pid?: string) {
    reset();
    if (pid) {
      profileId.value = pid;
    }

    showModal.value = true;
  }

  return {
    ...status,
    emails,
    stage,
    addEmails,
    removeEmail,
    emailInput,
    showModal,
    openModal,
    submit,
    reset,
  };
});
