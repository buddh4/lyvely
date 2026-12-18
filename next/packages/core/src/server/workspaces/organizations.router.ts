import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { OrganizationAddWorkspacePermission, WorkspaceSettingsManagePermission, zId } from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import { authedProcedure, publicProcedure, requirePermission, requireWorkspace } from '../rpc/procedures';
import {
  addToOrganization,
  getWorkspaceAccess,
  hasWorkspacePermission,
  listOrganizationWorkspaces,
  removeFromOrganization,
  toWorkspaceModel,
} from './workspaces.service';

export const organizationsRouter = {
  /**
   * Adds a workspace to an organization. Needs `workspaces.settings.manage` in the workspace and
   * `organizations.add-workspace` in the organization.
   */
  addWorkspace: authedProcedure
    .input(z.object({ oid: zId, wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const { db, platform, user } = context;
      const organization = await getWorkspaceAccess(db, input.oid, user, platform.config.visitors);
      if (!organization) throw new ORPCError('NOT_FOUND', { message: 'Organization not found' });
      if (!hasWorkspacePermission(platform, organization.workspace, organization.role, OrganizationAddWorkspacePermission)) {
        throw new ORPCError('FORBIDDEN', { message: `Missing permission ${OrganizationAddWorkspacePermission.id}` });
      }
      const workspace = unwrapOrThrow(await addToOrganization(db, organization.workspace, context.workspace), {
        not_an_organization: { code: 'BAD_REQUEST', message: 'Not an organization' },
        is_organization: { code: 'BAD_REQUEST', message: 'Organizations can not belong to an organization' },
        already_in_organization: { code: 'CONFLICT', message: 'The workspace belongs to another organization' },
      });
      return toWorkspaceModel(platform, workspace, context.role, context.groupIds);
    }),

  /** Takes a workspace out of its organization, by those who manage the settings of either. */
  removeWorkspace: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(async ({ context }) => {
      const { db, platform, user, workspace, role } = context;
      const oid = workspace.oid && workspace.oid !== workspace.id ? workspace.oid : undefined;
      if (!oid) throw new ORPCError('BAD_REQUEST', { message: 'The workspace belongs to no organization' });
      const organization = await getWorkspaceAccess(db, oid, user, platform.config.visitors);
      const allowed =
        hasWorkspacePermission(platform, workspace, role, WorkspaceSettingsManagePermission) ||
        (!!organization &&
          hasWorkspacePermission(platform, organization.workspace, organization.role, WorkspaceSettingsManagePermission));
      if (!allowed) throw new ORPCError('FORBIDDEN');
      return toWorkspaceModel(platform, await removeFromOrganization(db, workspace), role, context.groupIds);
    }),

  /** The workspaces of an organization that the viewer can see. */
  workspaces: publicProcedure
    .input(z.object({ oid: zId }))
    .use(requireWorkspace(), (input) => input.oid)
    .handler(async ({ context }) => {
      const { db, platform, user, workspace } = context;
      if (workspace.type !== 'organization') throw new ORPCError('BAD_REQUEST', { message: 'Not an organization' });
      const entries = await listOrganizationWorkspaces(db, workspace.id, user, platform.config.visitors);
      return entries.map((entry) => toWorkspaceModel(platform, entry.workspace, entry.role, entry.groupIds));
    }),
};
