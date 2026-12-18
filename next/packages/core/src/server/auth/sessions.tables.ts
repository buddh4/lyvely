import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';

/** Each sign-in creates an independent session. Only the browser holds the bearer token. */
export const sessions = pgTable(
  'sessions',
  {
    ...baseColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_idx').on(t.tokenHash),
    index('sessions_uid_idx').on(t.uid),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ]
);
