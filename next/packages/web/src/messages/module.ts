import { registerContentType, StreamEntryLayout } from '../content';
import { translation } from '../i18n';
import { IModule } from '../core';
import { MessagePermissions } from '@lyvely/legacy-interface';
import { MESSAGES_MODULE_ID, MessageType } from '@lyvely/messages/shared';

export default () => {
  return {
    id: MESSAGES_MODULE_ID,
    permissions: MessagePermissions,
    i18n: {
      base: (locale: string) => import(`./locales/base.${locale}.json`),
    },
    init: () => {
      registerContentType({
        definition: MessageType,
        moduleId: MESSAGES_MODULE_ID,
        name: translation('messages.content.name'),
        icon: 'stream',
        meta: {
          isCollaborative: false,
        },
        interfaces: {
          upsert: {
            // Text entered in the stream's input arrives as the title of the new content.
            createModel: (init) => ({ text: init?.text ?? init?.title ?? '' }),
            editModel: (message) => ({ text: message.content.text ?? '' }),
            component: () => import('./components/UpsertMessageModal.vue'),
          },
          stream: {
            entryOptions: {
              layout: StreamEntryLayout.Message,
            },
            details: () => import('./components/MessageDetails.vue'),
          },
        },
      });
    },
  } as IModule;
};
