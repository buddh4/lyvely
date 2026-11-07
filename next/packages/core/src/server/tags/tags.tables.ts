import { pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { workspaceColumns } from '../workspaces/workspaces.tables';

/** Tags of a workspace. Content refers to them by id in `content.tag_ids`. */
export const tags = pgTable(
  'tags',
  {
    ...workspaceColumns(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    description: text('description'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('tags_wid_name_idx').on(t.wid, sql`lower(${t.name})`)]
);

export type TagRow = typeof tags.$inferSelect;
