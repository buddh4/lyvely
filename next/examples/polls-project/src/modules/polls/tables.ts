import { baseColumns, content, users } from '@lyvely-next/core/server';
import { pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** One vote per user and poll; per-user state lives in a side table, not in the poll's jsonb. */
export const pollVotes = pgTable(
  'poll_votes',
  {
    ...baseColumns(),
    cid: uuid('cid')
      .notNull()
      .references(() => content.id, { onDelete: 'cascade' }),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    optionId: text('option_id').notNull(),
  },
  (t) => [uniqueIndex('poll_votes_cid_uid_idx').on(t.cid, t.uid)]
);
