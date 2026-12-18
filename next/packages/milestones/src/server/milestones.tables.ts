import { index, pgTable, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { content, workspaceColumns } from '@lyvely/core/server';

/** The milestone content belongs to; content belongs to at most one. */
export const milestoneRelations = pgTable(
  'milestone_relations',
  {
    ...workspaceColumns(),
    cid: uuid('cid')
      .notNull()
      .references(() => content.id, { onDelete: 'cascade' }),
    mid: uuid('mid')
      .notNull()
      .references(() => content.id, { onDelete: 'cascade' }),
  },
  (t) => [
    uniqueIndex('milestone_relations_cid_idx').on(t.cid),
    index('milestone_relations_mid_idx').on(t.mid),
  ]
);
