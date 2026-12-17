import { index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../db/columns';
import { users } from '../users/users.tables';
import type { CalendarPreferences, ContentRole, MembershipRole } from '@/shared';

/** A private workspace of one user, a group, or an organization that other workspaces belong to. */
export type WorkspaceType = 'user' | 'group' | 'organization';

/** Per-workspace overrides of registered permissions and features, keyed by their ids. */
export interface WorkspaceSettings {
  /** Roles of workspace and content permissions, by permission id. */
  permissions?: Record<string, ContentRole>;
  features?: Record<string, boolean>;
  calendar?: CalendarPreferences;
}

export const workspaces = pgTable(
  'workspaces',
  {
    ...baseColumns(),
    name: text('name').notNull(),
    description: text('description'),
    handle: text('handle').notNull(),
    type: text('type').$type<WorkspaceType>().notNull(),
    /** Role level that may see the workspace, see `roleLevel()`. */
    visibility: smallint('visibility').notNull(),
    settings: jsonb('settings').$type<WorkspaceSettings>().notNull().default({}),
    /** Type of the uploaded avatar image, see `setAvatar`. */
    avatarType: text('avatar_type'),
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
    /** Sum of the points earned in the workspace, see `addScore`. */
    score: integer('score').notNull().default(0),
    /** Set while archived: the workspace stays readable, but nothing in it can be changed, see `hasWorkspacePermission`. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
  },
  (t) => [uniqueIndex('workspaces_handle_idx').on(t.handle)]
);

/** Columns of every table whose rows belong to a workspace. */
export const workspaceColumns = () => ({
  ...baseColumns(),
  wid: uuid('wid')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
});

export const memberships = pgTable(
  'memberships',
  {
    ...workspaceColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<MembershipRole>().notNull(),
    /** How the member appears in this workspace, instead of their account's name and avatar. */
    displayName: text('display_name'),
    description: text('description'),
    avatarType: text('avatar_type'),
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('memberships_wid_uid_idx').on(t.wid, t.uid), index('memberships_uid_idx').on(t.uid)]
);

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type MembershipRow = typeof memberships.$inferSelect;

/** Users following a workspace, who get the role `follower` there unless they are members. */
export const follows = pgTable(
  'follows',
  {
    ...workspaceColumns(),
    uid: uuid('uid')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('follows_wid_uid_idx').on(t.wid, t.uid), index('follows_uid_idx').on(t.uid)]
);
