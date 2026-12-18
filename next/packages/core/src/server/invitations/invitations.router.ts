import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { MEMBERSHIP_ROLES, WorkspaceMembersManagePermission, hasRole, zId } from '@/shared';
import { authedProcedure, can, publicProcedure } from '../rpc/procedures';
import { getWorkspaceAccess } from '../workspaces/workspaces.service';
import {
  acceptInvitation,
  findInvitationByToken,
  findPendingInvitation,
  sendInvitations,
  toInvitationInfo,
} from './invitations.service';

export const invitationsRouter = {
  /**
   * Invites people by email to a workspace, or without `wid` to the platform. Workspace invitations need
   * `workspaces.members.manage`, and nobody can invite with a role above their own.
   */
  send: authedProcedure
    .input(
      z.object({
        wid: zId.optional(),
        emails: z.array(z.email()).min(1).max(20),
        role: z.enum(MEMBERSHIP_ROLES).exclude(['owner']).default('member'),
      })
    )
    .handler(async ({ context, input }) => {
      let workspace: { id: string; name: string } | undefined;
      if (input.wid) {
        const access = await getWorkspaceAccess(
          context.db,
          input.wid,
          context.user,
          context.platform.config.visitors
        );
        if (!access) throw new ORPCError('NOT_FOUND', { message: 'Workspace not found' });
        const workspaceContext = {
          ...context,
          workspace: access.workspace,
          role: access.role,
          groupIds: access.groupIds,
        };
        if (
          !can(workspaceContext, WorkspaceMembersManagePermission) ||
          !hasRole(access.role, input.role)
        ) {
          throw new ORPCError('FORBIDDEN');
        }
        workspace = access.workspace;
      } else if (context.platform.config.registrationMode === 'none') {
        throw new ORPCError('FORBIDDEN', { message: 'Registration is closed' });
      }
      await sendInvitations(context.db, context.platform, context.user, { workspace, ...input });
    }),

  /** The invitation of a mailed link, for the screen it opens. */
  byToken: publicProcedure
    .input(z.object({ token: z.string().max(200) }))
    .handler(async ({ context, input }) => {
      const invitation = await findInvitationByToken(context.db, input.token);
      if (!invitation) throw new ORPCError('NOT_FOUND', { message: 'Invitation not found' });
      return toInvitationInfo(context.db, invitation);
    }),

  /** The signed-in user's pending invitation to a workspace. */
  mine: authedProcedure.input(z.object({ wid: zId })).handler(async ({ context, input }) => {
    const invitation = await findPendingInvitation(context.db, input.wid, context.user.email);
    if (!invitation) throw new ORPCError('NOT_FOUND', { message: 'Invitation not found' });
    return toInvitationInfo(context.db, invitation);
  }),

  accept: authedProcedure.input(z.object({ wid: zId })).handler(async ({ context, input }) => {
    const invitation = await findPendingInvitation(context.db, input.wid, context.user.email);
    if (!invitation) throw new ORPCError('NOT_FOUND', { message: 'Invitation not found' });
    await acceptInvitation(context.db, context.platform, invitation, context.user.id);
  }),
};
