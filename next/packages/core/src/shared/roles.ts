/**
 * Workspace roles ordered from most to least privileged, matching the levels of v1's `ProfileRoleLevel`.
 *
 * A role's level is its index in this list, so a lower level means more privileges. Visibility of workspaces and
 * content is stored as a role level: everyone with that level or lower may read.
 */
export const WORKSPACE_ROLES = [
  'owner',
  'admin',
  'moderator',
  'member',
  'guest',
  'organization',
  'follower',
  'user',
  'visitor',
] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Roles that can be assigned through a membership. The others are derived from the session or relations. */
export const MEMBERSHIP_ROLES = ['owner', 'admin', 'moderator', 'member', 'guest'] as const;

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export function roleLevel(role: WorkspaceRole): number {
  return WORKSPACE_ROLES.indexOf(role);
}

export function roleOfLevel(level: number): WorkspaceRole {
  const role = WORKSPACE_ROLES.at(level);
  if (!role) throw new Error(`Invalid role level ${level}`);
  return role;
}

/**
 * Roles on a content, from most to least privileged. Workspace owners and admins keep their rank, followed by the
 * roles a user has on the content itself, and then the other workspace roles.
 *
 * See `contentRole` for how they are resolved.
 */
export const CONTENT_ROLES = [
  'owner',
  'admin',
  'manager',
  'author',
  'assignee',
  'moderator',
  'member',
  'guest',
  'organization',
  'follower',
  'user',
  'visitor',
] as const;

export type ContentRole = (typeof CONTENT_ROLES)[number];

/** Roles of users on the whole platform, from most to least privileged. Visitors are not signed in. */
export const GLOBAL_ROLES = ['admin', 'moderator', 'user', 'visitor'] as const;

export type GlobalRole = (typeof GLOBAL_ROLES)[number];

/** Global roles that can be stored on a user. */
export const USER_GLOBAL_ROLES = ['admin', 'moderator', 'user'] as const;

export type UserGlobalRole = (typeof USER_GLOBAL_ROLES)[number];

/** How a viewer relates to a content, besides their role in its workspace. */
export interface ContentRelations {
  manager?: boolean;
  author?: boolean;
  assignee?: boolean;
}

/**
 * The role of a viewer on a content. While they are a member of the workspace, its managers rank as `manager`, its
 * author as `author` and its assignees as `assignee`, unless their workspace role ranks higher.
 */
export function contentRole(role: WorkspaceRole, relations: ContentRelations): ContentRole {
  if (!hasRole(role, 'member') || hasRole(role, 'admin')) return role;
  if (relations.manager) return 'manager';
  if (relations.author) return 'author';
  if (relations.assignee) return 'assignee';
  return role;
}

/** Whether `actual` has at least the privileges of `required`. */
export function hasRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  return roleLevel(actual) <= roleLevel(required);
}

/** Whether a viewer with the given role may read something with the given visibility. */
export function canSee(role: WorkspaceRole, visibility: WorkspaceRole): boolean {
  return hasRole(role, visibility);
}
