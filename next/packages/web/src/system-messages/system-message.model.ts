import type { ContentModel, SYSTEM_MESSAGE_TYPE, SystemMessageConfig } from '@lyvely/core/shared';

/** Content whose title and text are translation keys, filled with `config.params`. */
export type SystemMessageModel = ContentModel<typeof SYSTEM_MESSAGE_TYPE, SystemMessageConfig>;
