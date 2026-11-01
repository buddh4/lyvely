import { hasRole, type WorkspaceRole } from './roles';

/**
 * A workspace permission. Workspaces can change the role it is granted to, within `min` and `max`.
 */
export interface Permission {
  /** Unique id, prefixed with the module id, e.g. `polls.create`. */
  id: string;
  moduleId: string;
  /** Translatable name and description for the permission settings. */
  name?: string;
  description?: string;
  /** Least privileged role granted this permission unless the workspace configures another. */
  default: WorkspaceRole;
  /** Roles at least this privileged always keep the permission. Defaults to `owner`. */
  min?: WorkspaceRole;
  /** No role less privileged than this can be granted the permission. Defaults to `visitor`. */
  max?: WorkspaceRole;
}

export function definePermission(permission: Permission): Permission {
  if (!isGrantable(permission, permission.default)) {
    throw new Error(`Default role of permission "${permission.id}" is outside its min and max`);
  }
  return permission;
}

/** Whether a workspace may grant `permission` to `role`. */
export function isGrantable(permission: Permission, role: WorkspaceRole): boolean {
  return hasRole(permission.min ?? 'owner', role) && hasRole(role, permission.max ?? 'visitor');
}
