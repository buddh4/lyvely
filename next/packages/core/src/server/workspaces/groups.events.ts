import type { Db } from '../db/database';
import { defineEvent } from '../platform/events';
import type { MemberGroupRow } from './workspaces.tables';

export interface MemberGroupDeletedPayload {
  /** The transaction deleting the group. */
  db: Db;
  group: MemberGroupRow;
}

/**
 * Emitted inside the transaction deleting a member group (`{ sequential: true, throwOnError: true }`). Modules storing
 * group ids remove them here; a failing handler rolls the deletion back.
 */
export const MemberGroupDeletedEvent = defineEvent<MemberGroupDeletedPayload>(
  'workspaces.group-deleted'
);
