import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { authedProcedure, publicProcedure, requirePermission, requireProfile } from '../rpc/procedures';
import { findUserByEmail } from '../users/users.service';
import {
  MEMBERSHIP_ROLES,
  PROFILE_ROLES,
  ProfileMembersManagePermission,
  ProfileSettingsManagePermission,
  hasRole,
  isGrantable,
  zId,
} from '@/shared';
import {
  createProfile,
  findProfileIdByHandle,
  getMembershipRole,
  getProfileAccess,
  listMembers,
  listUserProfiles,
  setMembership,
  toProfileModel,
  updateProfileSetting,
} from './profiles.service';

export const profilesRouter = {
  /** Profiles the signed-in user is a member of. */
  mine: authedProcedure.handler(async ({ context }) => {
    const rows = await listUserProfiles(context.db, context.user.id);
    return rows.map(({ profile, role }) => toProfileModel(context.platform, profile, role));
  }),

  get: publicProcedure
    .input(z.object({ pid: zId }))
    .use(requireProfile(), (input) => input.pid)
    .handler(({ context }) => toProfileModel(context.platform, context.profile, context.role)),

  byHandle: publicProcedure.input(z.object({ handle: z.string().max(100) })).handler(async ({ context, input }) => {
    const pid = await findProfileIdByHandle(context.db, input.handle);
    const access = pid ? await getProfileAccess(context.db, pid, context.user) : null;
    if (!access) throw new ORPCError('NOT_FOUND', { message: 'Profile not found' });
    return toProfileModel(context.platform, access.profile, access.role);
  }),

  /** Members of a profile, visible to whoever can see the profile. */
  members: publicProcedure
    .input(z.object({ pid: zId }))
    .use(requireProfile(), (input) => input.pid)
    .handler(({ context }) => listMembers(context.db, context.profile.id)),

  createGroup: authedProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(100),
        handle: z.string().regex(/^[a-z0-9-]{3,40}$/),
        visibility: z.enum(PROFILE_ROLES).default('member'),
      })
    )
    .handler(async ({ context, input }) => {
      const profile = await createProfile(context.db, context.user, { ...input, type: 'group' });
      return toProfileModel(context.platform, profile, 'owner');
    }),

  /**
   * Adds a user or changes their role. A stand-in for the invitation flow, which is not ported yet.
   * Nobody may grant or change roles above their own.
   */
  setMember: authedProcedure
    .input(z.object({ pid: zId, email: z.email(), role: z.enum(MEMBERSHIP_ROLES) }))
    .use(requireProfile(), (input) => input.pid)
    .use(requirePermission(ProfileMembersManagePermission))
    .handler(async ({ context, input }) => {
      if (!hasRole(context.role, input.role)) throw new ORPCError('FORBIDDEN');

      const user = await findUserByEmail(context.db, input.email);
      if (!user) throw new ORPCError('NOT_FOUND', { message: 'User not found' });

      const current = await getMembershipRole(context.db, input.pid, user.id);
      if (current && !hasRole(context.role, current)) throw new ORPCError('FORBIDDEN');

      await setMembership(context.db, input.pid, user.id, input.role);
    }),

  /** Grants a registered permission to another role, within the permission's min and max. */
  setPermission: authedProcedure
    .input(z.object({ pid: zId, permission: z.string(), role: z.enum(PROFILE_ROLES) }))
    .use(requireProfile(), (input) => input.pid)
    .use(requirePermission(ProfileSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const permission = context.platform.getPermission(input.permission);
      if (!permission) throw new ORPCError('NOT_FOUND', { message: 'Unknown permission' });
      if (!isGrantable(permission, input.role)) {
        throw new ORPCError('BAD_REQUEST', { message: `Permission ${permission.id} can't be granted to ${input.role}` });
      }
      await updateProfileSetting(context.db, input.pid, { permissions: { id: permission.id, value: input.role } });
    }),

  setFeature: authedProcedure
    .input(z.object({ pid: zId, feature: z.string(), enabled: z.boolean() }))
    .use(requireProfile(), (input) => input.pid)
    .use(requirePermission(ProfileSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const feature = context.platform.getFeature(input.feature);
      if (!feature) throw new ORPCError('NOT_FOUND', { message: 'Unknown feature' });
      if (feature.configurable === false) throw new ORPCError('BAD_REQUEST', { message: 'Feature is not configurable' });
      await updateProfileSetting(context.db, input.pid, { features: { id: feature.id, value: input.enabled } });
    }),
};
