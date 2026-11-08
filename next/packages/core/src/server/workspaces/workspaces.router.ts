import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  authedProcedure,
  publicProcedure,
  requireGlobalPermission,
  requirePermission,
  requireWorkspace,
} from '../rpc/procedures';
import { findUserByEmail } from '../users/users.service';
import { AvatarInput, setAvatar } from '../avatars/avatars.service';
import { unwrapOrThrow } from '../rpc/errors';
import {
  MEMBERSHIP_ROLES,
  WORKSPACE_ROLES,
  WorkspaceMembersManagePermission,
  WorkspaceSettingsManagePermission,
  hasRole,
  isGrantable,
  zId,
  CalendarPreferencesInput,
  CreateGroupWorkspacePermission,
} from '@/shared';
import {
  createWorkspace,
  findWorkspaceIdByHandle,
  getMembershipRole,
  getWorkspaceAccess,
  listMembers,
  listUserWorkspaces,
  setMembership,
  toWorkspaceModel,
  toWorkspaceSettings,
  updateWorkspaceSetting,
} from './workspaces.service';

export const workspacesRouter = {
  /** Workspaces the signed-in user is a member of. */
  mine: authedProcedure.handler(async ({ context }) => {
    const rows = await listUserWorkspaces(context.db, context.user.id);
    return rows.map(({ workspace, role }) => toWorkspaceModel(context.platform, workspace, role));
  }),

  get: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context }) => toWorkspaceModel(context.platform, context.workspace, context.role)),

  byHandle: publicProcedure.input(z.object({ handle: z.string().max(100) })).handler(async ({ context, input }) => {
    const wid = await findWorkspaceIdByHandle(context.db, input.handle);
    const access = wid ? await getWorkspaceAccess(context.db, wid, context.user, context.platform.config.visitors) : null;
    if (!access) throw new ORPCError('NOT_FOUND', { message: 'Workspace not found' });
    return toWorkspaceModel(context.platform, access.workspace, access.role);
  }),

  /** Members of a workspace, visible to whoever can see the workspace. */
  members: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context }) => listMembers(context.db, context.workspace.id)),

  createGroup: authedProcedure
    .use(requireGlobalPermission(CreateGroupWorkspacePermission))
    .input(
      z.object({
        name: z.string().trim().min(1).max(100),
        handle: z.string().regex(/^[a-z0-9-]{3,40}$/),
        visibility: z.enum(WORKSPACE_ROLES).default('member'),
      })
    )
    .handler(async ({ context, input }) => {
      const workspace = await createWorkspace(context.db, context.user, { ...input, type: 'group' });
      return toWorkspaceModel(context.platform, workspace, 'owner');
    }),

  /**
   * Adds a user or changes their role. A stand-in for the invitation flow, which is not ported yet.
   * Nobody may grant or change roles above their own.
   */
  setMember: authedProcedure
    .input(z.object({ wid: zId, email: z.email(), role: z.enum(MEMBERSHIP_ROLES) }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceMembersManagePermission))
    .handler(async ({ context, input }) => {
      if (!hasRole(context.role, input.role)) throw new ORPCError('FORBIDDEN');

      const user = await findUserByEmail(context.db, input.email);
      if (!user) throw new ORPCError('NOT_FOUND', { message: 'User not found' });

      const current = await getMembershipRole(context.db, input.wid, user.id);
      if (current && !hasRole(context.role, current)) throw new ORPCError('FORBIDDEN');

      await setMembership(context.db, input.wid, user.id, input.role);
    }),

  setAvatar: authedProcedure
    .input(z.object({ wid: zId, file: AvatarInput }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(await setAvatar(context.db, context.platform.storage, { kind: 'workspace', id: input.wid }, input.file), {
        invalid_image: { code: 'BAD_REQUEST', message: 'Only JPEG, PNG and WebP images are supported' },
      })
    ),

  /** Changes the calendar preferences of a workspace; omitted fields stay as they are. */
  setCalendarPreferences: authedProcedure
    .input(CalendarPreferencesInput.extend({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const { wid, ...calendar } = input;
      for (const [id, value] of Object.entries(calendar)) {
        if (value !== undefined) await updateWorkspaceSetting(context.db, wid, { calendar: { id, value } });
      }
      return { ...context.workspace.settings.calendar, ...calendar };
    }),

  /** The permissions and features a workspace can configure. */
  settings: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(({ context }) => toWorkspaceSettings(context.platform, context.workspace)),

  /** Grants a registered permission to another role, within the permission's min and max. */
  setPermission: authedProcedure
    .input(z.object({ wid: zId, permission: z.string(), role: z.enum(WORKSPACE_ROLES) }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const permission = context.platform.getPermission(input.permission);
      if (!permission) throw new ORPCError('NOT_FOUND', { message: 'Unknown permission' });
      if (!isGrantable(permission, input.role)) {
        throw new ORPCError('BAD_REQUEST', { message: `Permission ${permission.id} can't be granted to ${input.role}` });
      }
      await updateWorkspaceSetting(context.db, input.wid, { permissions: { id: permission.id, value: input.role } });
    }),

  setFeature: authedProcedure
    .input(z.object({ wid: zId, feature: z.string(), enabled: z.boolean() }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const feature = context.platform.getFeature(input.feature);
      if (!feature) throw new ORPCError('NOT_FOUND', { message: 'Unknown feature' });
      if (feature.configurable === false) throw new ORPCError('BAD_REQUEST', { message: 'Feature is not configurable' });
      await updateWorkspaceSetting(context.db, input.wid, { features: { id: feature.id, value: input.enabled } });
    }),
};
