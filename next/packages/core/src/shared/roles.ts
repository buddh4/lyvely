/**
 * Profile roles ordered from most to least privileged, matching the levels of v1's `ProfileRoleLevel`.
 *
 * A role's level is its index in this list, so a lower level means more privileges. Visibility of profiles and
 * content is stored as a role level: everyone with that level or lower may read.
 */
export const PROFILE_ROLES = [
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

export type ProfileRole = (typeof PROFILE_ROLES)[number];

/** Roles that can be assigned through a membership. The others are derived from the session or relations. */
export const MEMBERSHIP_ROLES = ['owner', 'admin', 'moderator', 'member', 'guest'] as const;

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export function roleLevel(role: ProfileRole): number {
  return PROFILE_ROLES.indexOf(role);
}

export function roleOfLevel(level: number): ProfileRole {
  const role = PROFILE_ROLES.at(level);
  if (!role) throw new Error(`Invalid role level ${level}`);
  return role;
}

/** Whether `actual` has at least the privileges of `required`. */
export function hasRole(actual: ProfileRole, required: ProfileRole): boolean {
  return roleLevel(actual) <= roleLevel(required);
}

/** Whether a viewer with the given role may read something with the given visibility. */
export function canSee(role: ProfileRole, visibility: ProfileRole): boolean {
  return hasRole(role, visibility);
}
