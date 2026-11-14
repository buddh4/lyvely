import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { content, users, workspaceColumns } from '@lyvely/core/server';
import type { Timer } from '@lyvely/core/shared';

/** A user's own state of a task: when they closed a per-user task, and their timer of any task. */
export const taskUserStates = pgTable(
  'task_user_states',
  {
    ...workspaceColumns(),
    cid: uuid('cid')
      .notNull()
      .references(() => content.id, { onDelete: 'cascade' }),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Timing id of the period a per-user task is closed for. */
    doneTid: text('done_tid'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    timer: jsonb('timer').$type<Timer>().notNull().default({ spans: [] }),
  },
  (t) => [uniqueIndex('task_user_states_cid_uid_idx').on(t.cid, t.uid)]
);

export type TaskUserStateRow = typeof taskUserStates.$inferSelect;
