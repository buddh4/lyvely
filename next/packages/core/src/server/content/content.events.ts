import type { Db } from '../db/database';
import { defineEvent } from '../platform/events';
import type { SessionUser } from '../rpc/context';
import type { ContentModel } from '@/shared';

export interface ContentEventPayload {
  db: Db;
  model: ContentModel;
  actor: SessionUser;
}

/** Emitted after content of any type was written. Handlers run after the write; failures don't undo it. */
export const ContentCreatedEvent = defineEvent<ContentEventPayload>('content.created');
export const ContentUpdatedEvent = defineEvent<ContentEventPayload>('content.updated');
export const ContentDeletedEvent = defineEvent<ContentEventPayload>('content.deleted');
