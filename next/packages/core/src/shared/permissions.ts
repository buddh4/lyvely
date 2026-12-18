import { CONTENT_ROLES, GLOBAL_ROLES, WORKSPACE_ROLES } from './roles';

/** The roles of each permission type, from most to least privileged. */
export const PERMISSION_ROLES = {
  global: GLOBAL_ROLES,
  workspace: WORKSPACE_ROLES,
  content: CONTENT_ROLES,
} as const;

/**
 * - `global`: on the whole platform, by the user's global role; `config.permissions` can change its role
 * - `workspace`: in a workspace, by the user's role in it; the workspace settings can change its role
 * - `content`: on a content, by the user's content role, see `contentRole`; the workspace settings can change its role
 */
export type PermissionType = keyof typeof PERMISSION_ROLES;

export type PermissionRole<T extends PermissionType = PermissionType> =
  (typeof PERMISSION_ROLES)[T][number];

export interface PermissionOf<T extends PermissionType> {
  /** Unique id, prefixed with the module id, e.g. `polls.create`. */
  id: string;
  moduleId: string;
  type: T;
  /** Translatable name and description for the permission settings. */
  name?: string;
  description?: string;
  /** Least privileged role granted this permission unless it is configured otherwise. */
  default: PermissionRole<T>;
  /** Roles at least this privileged always keep the permission. Defaults to the most privileged role of the type. */
  min?: PermissionRole<T>;
  /** No role less privileged than this can be granted the permission. Defaults to the least privileged role. */
  max?: PermissionRole<T>;
}

/** A permission of any type, or of the given type. */
export type Permission<T extends PermissionType = PermissionType> = {
  [K in T]: PermissionOf<K>;
}[T];

export type GlobalPermission = Permission<'global'>;
export type WorkspacePermission = Permission<'workspace'>;
export type ContentPermission = Permission<'content'>;

export function definePermission<const T extends PermissionType>(
  permission: PermissionOf<T>
): Permission<T> {
  const p = permission as Permission;
  if (!isGrantable(p, p.default)) {
    throw new Error(`Default role of permission "${p.id}" is outside its min and max`);
  }
  return permission as Permission<T>;
}

function roleIndex(type: PermissionType, role: string): number {
  return (PERMISSION_ROLES[type] as readonly string[]).indexOf(role);
}

/** Whether `actual` has at least the privileges of `required`, among the roles of a permission type. */
export function hasPermissionRole(type: PermissionType, actual: string, required: string): boolean {
  const index = roleIndex(type, actual);
  return index >= 0 && index <= roleIndex(type, required);
}

/** Whether `permission` may be granted to `role`, which must be a role of its type within `min` and `max`. */
export function isGrantable(permission: Permission, role: string): boolean {
  const roles = PERMISSION_ROLES[permission.type] as readonly string[];
  const index = roleIndex(permission.type, role);
  return (
    index >= 0 &&
    index >= roleIndex(permission.type, permission.min ?? roles[0]!) &&
    index <= roleIndex(permission.type, permission.max ?? roles[roles.length - 1]!)
  );
}

/**
 * Whether a permission reaches a user through their member groups: one of their `groupIds` is among the `granted`
 * groups, and their `role` is at least the permission's `max`. Groups widen a permission only as far as a workspace
 * could grant it to roles, e.g. never to guests or to roles below `max`.
 */
export function isGrantedToGroups(
  permission: Permission,
  role: string,
  granted: readonly string[] | undefined,
  groupIds: readonly string[]
): boolean {
  const roles = PERMISSION_ROLES[permission.type] as readonly string[];
  if (!hasPermissionRole(permission.type, role, permission.max ?? roles[roles.length - 1]!)) {
    return false;
  }
  return !!granted?.some((id) => groupIds.includes(id));
}
