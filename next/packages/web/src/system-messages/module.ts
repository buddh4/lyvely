import { registerContentType } from '../content';
import { translation } from '../i18n';
import { IModule } from '../core';
import { SYSTEM_MESSAGES_MODULE_ID } from '@lyvely/legacy-interface';
import { SYSTEM_MESSAGE_TYPE } from '@lyvely/core/shared';

export default () => {
  return {
    id: SYSTEM_MESSAGES_MODULE_ID,
    icon: 'lyvely',
    i18n: {
      base: (locale: string) => import(`./locales/base.${locale}.json`),
    },
    init: () => {
      registerContentType({
        definition: { type: SYSTEM_MESSAGE_TYPE },
        moduleId: SYSTEM_MESSAGES_MODULE_ID,
        name: translation('system-messages.content.name'),
        interfaces: {
          upsert: false,
          stream: {
            entry: () => import('./components/SystemMessageStreamEntry.vue'),
            details: () => import('./components/SystemMessageDetails.vue'),
          },
        },
      });
    },
  } as IModule;
};
