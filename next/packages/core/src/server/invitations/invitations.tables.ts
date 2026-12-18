import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { MembershipRole } from '@/shared';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';
import { workspaces } from '../workspaces/workspaces.tables';

/** An invitation by email, to a workspace or, without `wid`, to the platform. */
export const invitations = pgTable(
  'invitations',
  {
    ...baseColumns(),
    wid: uuid('wid').references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Stored lower case. */
    email: text('email').notNull(),
    role: text('role').$type<MembershipRole>().notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  },
  (t) => [check('invitations_email_lowercase', sql`${t.email} = lower(${t.email})`)]
);

export type InvitationRow = typeof invitations.$inferSelect;
