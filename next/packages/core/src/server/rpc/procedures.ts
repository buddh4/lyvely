import { ORPCError, os } from '@orpc/server';
import { readSessionUser } from '../auth/session';
import { getWorkspaceAccess, hasWorkspacePermission } from '../workspaces/workspaces.service';
import type { WorkspaceRow } from '../workspaces/workspaces.tables';
import { hasRole, type Feature, type GlobalPermission, type Permission, type WorkspaceRole } from '@/shared';
import type { BaseContext, SessionUser } from './context';

export interface SessionContext extends BaseContext {
  user: SessionUser | null;
}

export interface WorkspaceContext extends SessionContext {
  workspace: WorkspaceRow;
  /** The viewer's role in `workspace`. */
  role: WorkspaceRole;
}

const base = os.$context<BaseContext>();

/** Callable by anyone; `context.user` is `null` for guests. */
export const publicProcedure = base.use(async ({ context, next }) =>
  next({ context: { user: await readSessionUser(context) } })
);

/** Requires a signed-in user. */
export const authedProcedure = publicProcedure.use(({ context, next }) => {
  if (!context.user) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { user: context.user } });
});

/**
 * Loads the workspace given by the mapped input and checks the viewer's role.
 * Prefer `requirePermission` after it over a fixed role, so workspaces can configure access.
 *
 * Usage: `publicProcedure.input(z.object({ wid: zId })).use(requireWorkspace(), (i) => i.wid)`
 */
export const requireWorkspace = (required: WorkspaceRole = 'visitor') =>
  os.$context<SessionContext>().middleware(async ({ context, next }, wid: string) => {
    const access = await getWorkspaceAccess(context.db, wid, context.user, context.platform.config.visitors);
    if (!access) throw new ORPCError('NOT_FOUND', { message: 'Workspace not found' });
    if (!hasRole(access.role, required)) throw new ORPCError('FORBIDDEN');
    return next({ context: { workspace: access.workspace, role: access.role } });
  });

/** Whether the viewer has a permission in the current workspace. */
export function can(context: WorkspaceContext, permission: Permission): boolean {
  return hasWorkspacePermission(context.platform, context.workspace, context.role, permission);
}

/** Requires a permission in the current workspace. Must run after `requireWorkspace`. */
export const requirePermission = (permission: Permission) =>
  os.$context<WorkspaceContext>().middleware(({ context, next }) => {
    if (!can(context, permission)) throw new ORPCError('FORBIDDEN', { message: `Missing permission ${permission.id}` });
    return next();
  });

/** Requires a feature to be enabled in the current workspace; passes if `feature` is undefined. */
export const requireFeature = (feature: Feature | undefined) =>
  os.$context<WorkspaceContext>().middleware(({ context, next }) => {
    if (feature && !context.platform.isFeatureEnabled(context.workspace.settings, feature)) {
      throw new ORPCError('FORBIDDEN', { message: `Feature ${feature.id} is disabled` });
    }
    return next();
  });

/** Fails unless the signed-in user, or a visitor, has a global permission. */
export const requireGlobalPermission = (permission: GlobalPermission) =>
  os.$context<SessionContext>().middleware(({ context, next }) => {
    if (!context.platform.hasGlobalPermission(context.user, permission)) throw new ORPCError('FORBIDDEN');
    return next();
  });
