import { hasRole, type ProfileRole } from './roles';

/**
 * A profile permission. Profiles can change the role it is granted to, within `min` and `max`.
 */
export interface Permission {
  /** Unique id, prefixed with the module id, e.g. `polls.create`. */
  id: string;
  moduleId: string;
  /** Translatable name and description for the permission settings. */
  name?: string;
  description?: string;
  /** Least privileged role granted this permission unless the profile configures another. */
  default: ProfileRole;
  /** Roles at least this privileged always keep the permission. Defaults to `owner`. */
  min?: ProfileRole;
  /** No role less privileged than this can be granted the permission. Defaults to `visitor`. */
  max?: ProfileRole;
}

export function definePermission(permission: Permission): Permission {
  if (!isGrantable(permission, permission.default)) {
    throw new Error(`Default role of permission "${permission.id}" is outside its min and max`);
  }
  return permission;
}

/** Whether a profile may grant `permission` to `role`. */
export function isGrantable(permission: Permission, role: ProfileRole): boolean {
  return hasRole(permission.min ?? 'owner', role) && hasRole(role, permission.max ?? 'visitor');
}
