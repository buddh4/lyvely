import { ORPCError, os } from '@orpc/server';
import { readSession } from '../auth/session';
import { getWorkspaceAccess, hasWorkspacePermission } from '../workspaces/workspaces.service';
import type { WorkspaceRow } from '../workspaces/workspaces.tables';
import type { ContentRow } from '../content/content.tables';
import {
  contentRole,
  hasRole,
  isGrantedToGroups,
  type ContentPermission,
  type GlobalFeature,
  type WorkspaceFeature,
  type GlobalPermission,
  type Permission,
  type WorkspacePermission,
  type WorkspaceRole,
} from '@/shared';
import { runWithActor, type AuthSession, type BaseContext, type SessionUser } from './context';
import type { Policy } from '../platform/policies';

export interface SessionContext extends BaseContext {
  user: SessionUser | null;
  session: AuthSession | null;
}

export interface WorkspaceContext extends SessionContext {
  workspace: WorkspaceRow;
  /** The viewer's role in `workspace`. */
  role: WorkspaceRole;
  /** Ids of the viewer's member groups in `workspace`. */
  groupIds: string[];
}

const base = os.$context<BaseContext>();

/** Callable by anyone; `context.user` is `null` for guests. */
export const publicProcedure = base.use(async ({ context, next }) => {
  const session = (await readSession(context)) ?? { user: null, session: null };
  return runWithActor(session.user, () => next({ context: session }));
});

/** Requires a signed-in user and an active session. */
export const authedProcedure = publicProcedure.use(({ context, next }) => {
  const { user, session } = context;
  if (!user || !session) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { user, session } });
});

/**
 * Loads the workspace given by the mapped input and checks the viewer's role.
 * Prefer `requirePermission` after it over a fixed role, so workspaces can configure access.
 *
 * Usage: `publicProcedure.input(z.object({ wid: zId })).use(requireWorkspace(), (i) => i.wid)`
 */
export const requireWorkspace = (required: WorkspaceRole = 'visitor') =>
  os.$context<SessionContext>().middleware(async ({ context, next }, wid: string) => {
    const access = await getWorkspaceAccess(
      context.db,
      wid,
      context.user,
      context.platform.config.visitors
    );
    if (!access) throw new ORPCError('NOT_FOUND', { message: 'Workspace not found' });
    if (!hasRole(access.role, required)) throw new ORPCError('FORBIDDEN');
    return next({
      context: { workspace: access.workspace, role: access.role, groupIds: access.groupIds },
    });
  });

export interface ContentContext extends WorkspaceContext {
  content: ContentRow;
}

/**
 * Whether the viewer has a permission: a global permission by their global role, a workspace permission by their role
 * in `context.workspace`, and a content permission by their role on `context.content`.
 */
export function can(context: SessionContext, permission: GlobalPermission): boolean;
export function can(context: WorkspaceContext, permission: WorkspacePermission): boolean;
export function can(context: ContentContext, permission: ContentPermission): boolean;
export function can(
  context: SessionContext & Partial<ContentContext>,
  permission: Permission
): boolean {
  const { platform, workspace, role, content, user, groupIds = [] } = context;
  switch (permission.type) {
    case 'global':
      return platform.hasPermission(permission, user?.role ?? 'visitor');
    case 'workspace':
      if (!workspace || !role) {
        throw new Error(`Workspace permission ${permission.id} checked without a workspace`);
      }
      return hasWorkspacePermission(platform, workspace, role, permission, groupIds);
    case 'content': {
      if (!workspace || !role || !content) {
        throw new Error(`Content permission ${permission.id} checked without a content`);
      }
      if (workspace.archivedAt) return false;
      const relations = user
        ? {
            manager: content.managerIds.includes(user.id),
            author: content.createdBy === user.id,
            assignee: content.assigneeIds.includes(user.id),
          }
        : {};
      const roleOnContent = contentRole(role, relations);
      if (platform.hasPermission(permission, roleOnContent, workspace.settings, content)) {
        return true;
      }
      // Groups set on the content replace those of the workspace.
      const granted =
        content.permissionGroups[permission.id] ??
        workspace.settings.permissionGroups?.[permission.id];
      return isGrantedToGroups(permission, roleOnContent, granted, groupIds);
    }
  }
}

function permissionCheck<TContext extends SessionContext>(permission: Permission) {
  return os.$context<TContext>().middleware(({ context, next }) => {
    if (!can(context as SessionContext & Partial<ContentContext>, permission as GlobalPermission)) {
      throw new ORPCError('FORBIDDEN', { message: `Missing permission ${permission.id}` });
    }
    return next();
  });
}

type PermissionMiddleware<TContext extends SessionContext> = ReturnType<
  typeof permissionCheck<TContext>
>;

/**
 * Requires a permission, see `can`. Workspace permissions must run after `requireWorkspace`, and content permissions
 * after `requireContent`.
 */
export function requirePermission(
  permission: GlobalPermission
): PermissionMiddleware<SessionContext>;
export function requirePermission(
  permission: WorkspacePermission
): PermissionMiddleware<WorkspaceContext>;
export function requirePermission(
  permission: ContentPermission
): PermissionMiddleware<ContentContext>;
export function requirePermission(permission: Permission) {
  return permissionCheck(permission);
}

function anyPermissionCheck<TContext extends SessionContext>(permissions: Permission[]) {
  return os.$context<TContext>().middleware(({ context, next }) => {
    const granted = permissions.some((permission) =>
      can(context as SessionContext & Partial<ContentContext>, permission as GlobalPermission)
    );
    if (!granted) {
      throw new ORPCError('FORBIDDEN', {
        message: `Missing one of the permissions ${permissions.map((p) => p.id).join(', ')}`,
      });
    }
    return next();
  });
}

/** Requires at least one of several permissions of the same type, see `requirePermission`. */
export function requireAnyPermission(
  permissions: GlobalPermission[]
): PermissionMiddleware<SessionContext>;
export function requireAnyPermission(
  permissions: WorkspacePermission[]
): PermissionMiddleware<WorkspaceContext>;
export function requireAnyPermission(
  permissions: ContentPermission[]
): PermissionMiddleware<ContentContext>;
export function requireAnyPermission(permissions: Permission[]) {
  return anyPermissionCheck(permissions);
}

function featureCheck<TContext extends SessionContext>(
  feature: GlobalFeature | WorkspaceFeature | undefined
) {
  return os.$context<TContext>().middleware(({ context, next }) => {
    const { workspace } = context as SessionContext & Partial<WorkspaceContext>;
    if (feature && !context.platform.isFeatureEnabled(feature, workspace)) {
      throw new ORPCError('FORBIDDEN', { message: `Feature ${feature.id} is disabled` });
    }
    return next();
  });
}

type FeatureMiddleware<TContext extends SessionContext> = ReturnType<typeof featureCheck<TContext>>;

/**
 * Requires a feature to be enabled; passes if `feature` is undefined. Workspace features must run after
 * `requireWorkspace` and are checked in its workspace.
 */
export function requireFeature(feature: GlobalFeature): FeatureMiddleware<SessionContext>;
export function requireFeature(
  feature: WorkspaceFeature | undefined
): FeatureMiddleware<WorkspaceContext>;
export function requireFeature(feature: GlobalFeature | WorkspaceFeature | undefined) {
  return featureCheck(feature);
}

/**
 * Requires a policy, or the check a project registered for it with `overridePolicy`, to grant access. Runs after the
 * middleware that provides the policy's context, e.g. `requireContent` for `ContentWritePolicy`.
 */
export function requirePolicy<TContext extends SessionContext>(policy: Policy<TContext>) {
  return os.$context<TContext>().middleware(async ({ context, next }) => {
    if (!(await context.platform.checkPolicy(policy, context))) {
      throw new ORPCError('FORBIDDEN', { message: `Denied by policy ${policy.id}` });
    }
    return next();
  });
}
