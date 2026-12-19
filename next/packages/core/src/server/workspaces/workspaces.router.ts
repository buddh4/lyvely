import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  authedProcedure,
  can,
  publicProcedure,
  requirePermission,
  requireWorkspace,
} from '../rpc/procedures';
import { findUserByEmail } from '../users/users.service';
import { AvatarInput, setAvatar } from '../avatars/avatars.service';
import { unwrapOrThrow } from '../rpc/errors';
import {
  CONTENT_ROLES,
  MEMBERSHIP_ROLES,
  WORKSPACE_ROLES,
  WorkspaceMembersManagePermission,
  WorkspaceSettingsManagePermission,
  hasRole,
  isGrantable,
  zId,
  CalendarPreferencesInput,
  CreateGroupWorkspacePermission,
  CreateOrganizationPermission,
  FollowWorkspacePermission,
  OrganizationCreateWorkspacePermission,
} from '@/shared';
import {
  changeMemberRole,
  createHandle,
  createWorkspace,
  findWorkspaceIdByHandle,
  leaveWorkspace,
  removeMember,
  setWorkspaceArchived,
  updateWorkspace,
  getMembershipRole,
  getWorkspaceAccess,
  hasWorkspacePermission,
  listMembers,
  listUserWorkspaces,
  setMembership,
  toWorkspaceModel,
  toWorkspaceSettings,
  updateWorkspaceSetting,
  followWorkspace,
  listFollowers,
  unfollowWorkspace,
} from './workspaces.service';
import { areGroupsOf } from './groups.service';

const workspaceName = z.string().trim().min(1).max(100);
const workspaceDescription = z.string().trim().max(500);

const memberChangeErrors = {
  not_found: { code: 'NOT_FOUND', message: 'Not a member of this workspace' },
  self: { code: 'BAD_REQUEST', message: 'Leave the workspace to end your own membership' },
  forbidden: { code: 'FORBIDDEN', message: 'You may not change this membership' },
} as const;

export const workspacesRouter = {
  /** Workspaces the signed-in user is a member of. */
  mine: authedProcedure.handler(async ({ context }) => {
    const rows = await listUserWorkspaces(context.db, context.user.id);
    return rows.map(({ workspace, role, groupIds }) =>
      toWorkspaceModel(context.platform, workspace, role, groupIds)
    );
  }),

  get: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context }) =>
      toWorkspaceModel(context.platform, context.workspace, context.role, context.groupIds)
    ),

  byHandle: publicProcedure
    .input(z.object({ handle: z.string().max(100) }))
    .handler(async ({ context, input }) => {
      const wid = await findWorkspaceIdByHandle(context.db, input.handle);
      const access = wid
        ? await getWorkspaceAccess(context.db, wid, context.user, context.platform.config.visitors)
        : null;
      if (!access) throw new ORPCError('NOT_FOUND', { message: 'Workspace not found' });
      return toWorkspaceModel(context.platform, access.workspace, access.role, access.groupIds);
    }),

  /** Members of a workspace, visible to whoever can see the workspace. */
  members: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context }) => listMembers(context.db, context.workspace.id)),

  /**
   * Creates a group, an organization, or another private workspace of the signed-in user. Groups and organizations
   * need a global permission.
   */
  create: authedProcedure
    .input(
      z.object({
        name: workspaceName,
        description: workspaceDescription.optional(),
        /** Generated from the name if omitted. */
        handle: z
          .string()
          .regex(/^[a-z0-9-]{3,40}$/)
          .optional(),
        type: z.enum(['user', 'group', 'organization']).default('group'),
        visibility: z.enum(WORKSPACE_ROLES).default('member'),
        /**
         * The organization the workspace belongs to, which can't be changed later. Needs
         * `organizations.create-workspace` there.
         */
        oid: zId.optional(),
      })
    )
    .handler(async ({ context, input }) => {
      if (input.type === 'group' && !can(context, CreateGroupWorkspacePermission)) {
        throw new ORPCError('FORBIDDEN');
      }
      if (input.type === 'organization' && !can(context, CreateOrganizationPermission)) {
        throw new ORPCError('FORBIDDEN');
      }
      if (input.oid) {
        const organization = await getWorkspaceAccess(
          context.db,
          input.oid,
          context.user,
          context.platform.config.visitors
        );
        if (!organization) throw new ORPCError('NOT_FOUND', { message: 'Organization not found' });
        if (organization.workspace.type !== 'organization' || input.type === 'organization') {
          throw new ORPCError('BAD_REQUEST', {
            message: 'Only workspaces other than organizations belong to an organization',
          });
        }
        const { workspace: org, role, groupIds } = organization;
        if (
          !hasWorkspacePermission(
            context.platform,
            org,
            role,
            OrganizationCreateWorkspacePermission,
            groupIds
          )
        ) {
          throw new ORPCError('FORBIDDEN', {
            message: `Missing permission ${OrganizationCreateWorkspacePermission.id}`,
          });
        }
      }
      const handle = input.handle ?? createHandle(input.name);
      const workspace = await createWorkspace(context.db, context.platform, context.user, {
        ...input,
        handle,
      });
      // A new workspace has no member groups yet.
      return toWorkspaceModel(context.platform, workspace, 'owner', []);
    }),

  /** Changes name, description or visibility; omitted fields stay as they are. */
  update: authedProcedure
    .input(
      z.object({
        wid: zId,
        name: workspaceName.optional(),
        description: workspaceDescription.nullish(),
        visibility: z.enum(WORKSPACE_ROLES).optional(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const { wid, ...data } = input;
      return toWorkspaceModel(
        context.platform,
        await updateWorkspace(context.db, context.platform, wid, data),
        context.role,
        context.groupIds
      );
    }),

  /** Makes a workspace read-only, see `hasWorkspacePermission`. Only its owner may archive or restore it. */
  archive: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace('owner'), (input) => input.wid)
    .handler(async ({ context, input }) =>
      toWorkspaceModel(
        context.platform,
        await setWorkspaceArchived(context.db, context.platform, input.wid, true),
        context.role,
        context.groupIds
      )
    ),

  restore: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace('owner'), (input) => input.wid)
    .handler(async ({ context, input }) =>
      toWorkspaceModel(
        context.platform,
        await setWorkspaceArchived(context.db, context.platform, input.wid, false),
        context.role,
        context.groupIds
      )
    ),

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

      await setMembership(context.db, context.platform, input.wid, user.id, input.role);
    }),

  /** Changes the role of another member, within the actor's own role, see `checkMemberChange`. */
  setMemberRole: authedProcedure
    .input(z.object({ wid: zId, uid: zId, role: z.enum(MEMBERSHIP_ROLES) }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceMembersManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await changeMemberRole(
          context.db,
          context.platform,
          input.wid,
          { uid: context.user.id, role: context.role },
          input.uid,
          input.role
        ),
        memberChangeErrors
      )
    ),

  removeMember: authedProcedure
    .input(z.object({ wid: zId, uid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceMembersManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await removeMember(
          context.db,
          context.platform,
          input.wid,
          { uid: context.user.id, role: context.role },
          input.uid
        ),
        memberChangeErrors
      )
    ),

  /** Follows a workspace the user can see, which gives them the role `follower` there unless they are a member. */
  follow: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(FollowWorkspacePermission))
    .handler(async ({ context, input }) => {
      await followWorkspace(context.db, context.platform, input.wid, context.user.id);
    }),

  unfollow: authedProcedure.input(z.object({ wid: zId })).handler(async ({ context, input }) => {
    await unfollowWorkspace(context.db, context.platform, input.wid, context.user.id);
  }),

  /** The followers of a workspace, for those who may manage its members. */
  followers: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceMembersManagePermission))
    .handler(({ context, input }) => listFollowers(context.db, input.wid)),

  /** Ends the signed-in user's membership. */
  leave: authedProcedure.input(z.object({ wid: zId })).handler(async ({ context, input }) =>
    unwrapOrThrow(await leaveWorkspace(context.db, context.platform, input.wid, context.user.id), {
      not_member: { code: 'NOT_FOUND', message: 'Not a member of this workspace' },
      owner: { code: 'BAD_REQUEST', message: 'The owner cannot leave the workspace' },
    })
  ),

  setAvatar: authedProcedure
    .input(z.object({ wid: zId, file: AvatarInput }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setAvatar(
          context.db,
          context.platform,
          { kind: 'workspace', id: input.wid },
          input.file
        ),
        {
          invalid_image: {
            code: 'BAD_REQUEST',
            message: 'Only JPEG, PNG and WebP images are supported',
          },
        }
      )
    ),

  /** Changes the calendar preferences of a workspace; omitted fields stay as they are. */
  setCalendarPreferences: authedProcedure
    .input(CalendarPreferencesInput.extend({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const { wid, ...calendar } = input;
      for (const [id, value] of Object.entries(calendar)) {
        if (value !== undefined) {
          await updateWorkspaceSetting(context.db, context.platform, wid, {
            calendar: { id, value },
          });
        }
      }
      return { ...context.workspace.settings.calendar, ...calendar };
    }),

  /** The permissions and features a workspace can configure. */
  settings: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(({ context }) => toWorkspaceSettings(context.platform, context.workspace)),

  /** Grants a workspace or content permission to another role of its type, within the permission's min and max. */
  setPermission: authedProcedure
    .input(z.object({ wid: zId, permission: z.string(), role: z.enum(CONTENT_ROLES) }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const permission = context.platform.getPermission(input.permission);
      if (!permission || permission.type === 'global') {
        throw new ORPCError('NOT_FOUND', { message: 'Unknown permission' });
      }
      if (!isGrantable(permission, input.role)) {
        throw new ORPCError('BAD_REQUEST', {
          message: `Permission ${permission.id} can't be granted to ${input.role}`,
        });
      }
      await updateWorkspaceSetting(context.db, context.platform, input.wid, {
        permissions: { id: permission.id, value: input.role },
      });
    }),

  /**
   * Grants a workspace or content permission to member groups of the workspace besides its role; an empty list grants
   * it to roles only.
   */
  setPermissionGroups: authedProcedure
    .input(z.object({ wid: zId, permission: z.string(), groupIds: z.array(zId).max(50) }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const permission = context.platform.getPermission(input.permission);
      if (!permission || permission.type === 'global') {
        throw new ORPCError('NOT_FOUND', { message: 'Unknown permission' });
      }
      if (!(await areGroupsOf(context.db, input.wid, input.groupIds))) {
        throw new ORPCError('BAD_REQUEST', { message: 'Unknown group' });
      }
      const value = [...new Set(input.groupIds)];
      await updateWorkspaceSetting(context.db, context.platform, input.wid, {
        permissionGroups: { id: permission.id, value },
      });
    }),

  setFeature: authedProcedure
    .input(z.object({ wid: zId, feature: z.string(), enabled: z.boolean() }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const feature = context.platform.getFeature(input.feature);
      if (!feature || feature.type === 'global') {
        throw new ORPCError('NOT_FOUND', { message: 'Unknown feature' });
      }
      if (!context.platform.isFeatureInstallable(feature, context.workspace.type)) {
        throw new ORPCError('BAD_REQUEST', { message: 'Feature is not installable' });
      }
      await updateWorkspaceSetting(context.db, context.platform, input.wid, {
        features: { id: feature.id, value: input.enabled },
      });
    }),
};
