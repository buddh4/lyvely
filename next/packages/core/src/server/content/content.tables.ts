import {
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ContentRole } from '@/shared';
import { softDeleteColumns } from '../db/columns';
import { workspaceColumns } from '../workspaces/workspaces.tables';
import { users } from '../users/users.tables';

/**
 * One table for all content types.
 *
 * Fields shared by every type are columns. `config` (the type's definition, changed by updates) and `state`
 * (shared mutable state, changed by domain actions) hold what differs per type. Per-user state belongs in side
 * tables, not in jsonb arrays.
 */
export const content = pgTable(
  'content',
  {
    ...workspaceColumns(),
    type: text('type').notNull(),
    parentId: uuid('parent_id'),
    /** Replies that are not deleted. Stored so that a reply changes this row, which updates live clients. */
    childCount: integer('child_count').notNull().default(0),
    /** Position within lists sorted by hand, e.g. a calendar plan interval. Unsorted content has none. */
    sortOrder: integer('sort_order'),
    tagIds: uuid('tag_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Users with the content role `manager`, see `contentRole`. */
    managerIds: uuid('manager_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Users with the content role `assignee`. */
    assigneeIds: uuid('assignee_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Roles of content permissions for this content only, by permission id; they override the workspace settings. */
    permissions: jsonb('permissions').$type<Record<string, ContentRole>>().notNull().default({}),
    /** Member groups of content permissions for this content only, by permission id; they replace the workspace's. */
    permissionGroups: jsonb('permission_groups')
      .$type<Record<string, string[]>>()
      .notNull()
      .default({}),
    title: text('title'),
    text: text('text'),
    config: jsonb('config').$type<unknown>().notNull().default({}),
    state: jsonb('state').$type<unknown>().notNull().default({}),
    /** Role level that may see the content, see `roleLevel()`. */
    visibility: smallint('visibility').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    /** Sort key of the workspace stream; bumped when content should move to the top. */
    streamAt: timestamp('stream_at', { withTimezone: true }).defaultNow().notNull(),
    /** Archived content stays readable, but streams only show it when asked for archived content. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...softDeleteColumns(),
  },
  (t) => [
    index('content_wid_stream_idx').on(t.wid, t.streamAt),
    index('content_wid_type_stream_idx').on(t.wid, t.type, t.streamAt),
  ]
);

export type ContentRow = typeof content.$inferSelect;
