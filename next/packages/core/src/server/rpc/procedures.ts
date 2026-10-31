import { ORPCError, os } from '@orpc/server';
import { readSessionUser } from '../auth/session';
import { getProfileAccess } from '../profiles/profiles.service';
import type { ProfileRow } from '../profiles/profiles.tables';
import { hasRole, type Feature, type Permission, type ProfileRole } from '@/shared';
import type { BaseContext, SessionUser } from './context';

export interface SessionContext extends BaseContext {
  user: SessionUser | null;
}

export interface ProfileContext extends SessionContext {
  profile: ProfileRow;
  /** The viewer's role in `profile`. */
  role: ProfileRole;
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
 * Loads the profile given by the mapped input and checks the viewer's role.
 * Prefer `requirePermission` after it over a fixed role, so profiles can configure access.
 *
 * Usage: `publicProcedure.input(z.object({ pid: zId })).use(requireProfile(), (i) => i.pid)`
 */
export const requireProfile = (required: ProfileRole = 'visitor') =>
  os.$context<SessionContext>().middleware(async ({ context, next }, pid: string) => {
    const access = await getProfileAccess(context.db, pid, context.user);
    if (!access) throw new ORPCError('NOT_FOUND', { message: 'Profile not found' });
    if (!hasRole(access.role, required)) throw new ORPCError('FORBIDDEN');
    return next({ context: { profile: access.profile, role: access.role } });
  });

/** Whether the viewer has a permission in the current profile. */
export function can(context: ProfileContext, permission: Permission): boolean {
  return context.platform.hasPermission(context.profile.settings, context.role, permission);
}

/** Requires a permission in the current profile. Must run after `requireProfile`. */
export const requirePermission = (permission: Permission) =>
  os.$context<ProfileContext>().middleware(({ context, next }) => {
    if (!can(context, permission)) throw new ORPCError('FORBIDDEN', { message: `Missing permission ${permission.id}` });
    return next();
  });

/** Requires a feature to be enabled in the current profile; passes if `feature` is undefined. */
export const requireFeature = (feature: Feature | undefined) =>
  os.$context<ProfileContext>().middleware(({ context, next }) => {
    if (feature && !context.platform.isFeatureEnabled(context.profile.settings, feature)) {
      throw new ORPCError('FORBIDDEN', { message: `Feature ${feature.id} is disabled` });
    }
    return next();
  });
