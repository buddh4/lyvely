import { contentCrud, defineModule } from '@lyvely/core/server';
import { MESSAGES_MODULE_ID, MessageType } from '../shared';

/** Messages need nothing beyond the generic content procedures. */
export const messagesModule = defineModule({
  id: MESSAGES_MODULE_ID,
  contentTypes: [MessageType],
  router: contentCrud(MessageType),
});
