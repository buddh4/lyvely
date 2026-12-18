import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { zId } from '@/shared';
import { publicProcedure, requireWorkspace } from '../rpc/procedures';
import { listOrganizationWorkspaces, toWorkspaceModel } from './workspaces.service';

/**
 * A workspace's organization is chosen when it is created, see `workspaces.create`, and never changes afterwards.
 */
export const organizationsRouter = {
  /** The workspaces of an organization that the viewer can see. */
  workspaces: publicProcedure
    .input(z.object({ oid: zId }))
    .use(requireWorkspace(), (input) => input.oid)
    .handler(async ({ context }) => {
      const { db, platform, user, workspace } = context;
      if (workspace.type !== 'organization') {
        throw new ORPCError('BAD_REQUEST', { message: 'Not an organization' });
      }
      const entries = await listOrganizationWorkspaces(
        db,
        workspace.id,
        user,
        platform.config.visitors
      );
      return entries.map((entry) =>
        toWorkspaceModel(platform, entry.workspace, entry.role, entry.groupIds)
      );
    }),
};
