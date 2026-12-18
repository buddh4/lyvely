import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { messagesModule } from '@lyvely/messages/server';
import { MessageType } from '@lyvely/messages/shared';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus, v2 } from '../../core';
import { useContentStore } from '../../content/stores/content.store';
import { useWorkspaceStore } from '../../workspaces/stores/workspace.store';

export const useCreateMessageStore = defineStore('create-message', () => {
  const model = ref({ text: '' });
  const validator = ref(createI18nValidator(MessageType.create, model.value));
  const status = useStatus();

  function reset() {
    model.value = { text: '' };
    validator.value.setModel(model.value);
    status.resetStatus();
  }

  async function submit(parentId?: string) {
    // TODO: Error handling
    if (!(await validator.value.validate())) return;
    const wid = useWorkspaceStore().workspace!.id;
    const message = await loadingStatus(
      v2().module<typeof messagesModule>('messages').create({ wid, parentId, data: model.value }),
      status
    );
    reset();
    useContentStore().emitPostContentCreateEvent(message.type, message);
    return message;
  }

  return {
    model,
    submit,
  };
});
