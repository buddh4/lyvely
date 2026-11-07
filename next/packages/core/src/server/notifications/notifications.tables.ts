import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';
import { workspaces } from '../workspaces/workspaces.tables';

/** Where a notification leads in the web app: a path, within the workspace `wid` if given. */
export interface NotificationRoute {
  path: string;
  query?: Record<string, string>;
  wid?: string;
}

/**
 * One notification for one user. It stores the type and its params instead of text, so that clients render it
 * in the user's language.
 */
export const notifications = pgTable(
  'notifications',
  {
    ...baseColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    wid: uuid('wid').references(() => workspaces.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    params: jsonb('params').$type<Record<string, string>>().notNull().default({}),
    route: jsonb('route').$type<NotificationRoute>(),
    /** Who caused the notification, shown as its avatar. */
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    seenAt: timestamp('seen_at', { withTimezone: true }),
  },
  (t) => [index('notifications_uid_id_idx').on(t.uid, t.id)]
);

export type NotificationRow = typeof notifications.$inferSelect;
