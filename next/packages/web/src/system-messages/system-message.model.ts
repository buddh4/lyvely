import type { ContentModel } from '@lyvely/core/shared';

/** Content whose title and text are translation keys with these params. */
export interface SystemMessageModel extends ContentModel {
  content: ContentModel['content'] & { params?: Record<string, string> };
}
