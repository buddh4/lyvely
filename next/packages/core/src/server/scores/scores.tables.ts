import { date, index, integer, pgTable, uuid } from 'drizzle-orm/pg-core';
import { content } from '../content/content.tables';
import { users } from '../users/users.tables';
import { workspaceColumns } from '../workspaces/workspaces.tables';

/**
 * Points users earned in a workspace, e.g. for a done task. Taking points back adds negative points, so the entries
 * of a day add up to what was earned on it. `workspaces.score` holds the sum.
 */
export const scoreEntries = pgTable(
  'score_entries',
  {
    ...workspaceColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cid: uuid('cid').references(() => content.id, { onDelete: 'cascade' }),
    points: integer('points').notNull(),
    /** The calendar day the points count for. */
    date: date('date', { mode: 'string' }).notNull(),
  },
  (t) => [index('score_entries_wid_date_idx').on(t.wid, t.date)]
);

export type ScoreEntryRow = typeof scoreEntries.$inferSelect;
