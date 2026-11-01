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

/** Whether `actual` has at least the privileges of `required`. */
export function hasRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  return roleLevel(actual) <= roleLevel(required);
}

/** Whether a viewer with the given role may read something with the given visibility. */
export function canSee(role: WorkspaceRole, visibility: WorkspaceRole): boolean {
  return hasRole(role, visibility);
}
