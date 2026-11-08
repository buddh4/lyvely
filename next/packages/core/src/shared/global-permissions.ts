/** Roles of users on the whole platform, from most to least privileged. Visitors are not signed in. */
export const GLOBAL_ROLES = ['admin', 'moderator', 'user', 'visitor'] as const;

export type GlobalRole = (typeof GLOBAL_ROLES)[number];

/** Global roles that can be stored on a user. */
export const USER_GLOBAL_ROLES = ['admin', 'moderator', 'user'] as const;

export type UserGlobalRole = (typeof USER_GLOBAL_ROLES)[number];

/** Whether `actual` has at least the privileges of `required`. */
export function hasGlobalRole(actual: GlobalRole, required: GlobalRole): boolean {
  return GLOBAL_ROLES.indexOf(actual) <= GLOBAL_ROLES.indexOf(required);
}

/** A permission outside of workspaces, e.g. to create workspaces. `config.globalPermissions` can change its role. */
export interface GlobalPermission {
  /** Unique id, prefixed with the module id, e.g. `workspaces.create-group`. */
  id: string;
  moduleId: string;
  name?: string;
  description?: string;
  /** Least privileged global role granted this permission. */
  default: GlobalRole;
}

export function defineGlobalPermission(permission: GlobalPermission): GlobalPermission {
  return permission;
}
