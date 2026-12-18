import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { WorkspaceSettingsManagePermission, zId } from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import { authedProcedure, requirePermission, requireWorkspace } from '../rpc/procedures';
import type { WorkspaceContext } from '../rpc/procedures';
import { createGroup, deleteGroup, findGroup, listGroups, updateGroup } from './groups.service';

const groupName = z.string().trim().min(1).max(50);
const groupDescription = z.string().trim().max(200);
const groupUids = z.array(zId).max(500);
const groupErrors = {
  not_found: { code: 'NOT_FOUND', message: 'Group not found' },
  name_taken: { code: 'CONFLICT', message: 'A group with this name exists' },
  not_member: { code: 'BAD_REQUEST', message: 'Not a member of this workspace' },
} as const;

async function loadGroup(context: WorkspaceContext, id: string) {
  const group = await findGroup(context.db, context.workspace.id, id);
  if (!group) throw new ORPCError('NOT_FOUND', { message: 'Group not found' });
  return group;
}

/**
 * Member groups of a workspace, which permissions can be granted to besides a role. Putting someone into a group
 * grants them its permissions, so groups are managed with `workspaces.settings.manage`, like the grants themselves.
 */
export const groupsRouter = {
  /** The groups of a workspace with their members, for its members. */
  list: authedProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace('guest'), (input) => input.wid)
    .handler(({ context }) => listGroups(context.db, context.workspace.id)),

  /** Creates a group with the given members of the workspace. */
  create: authedProcedure
    .input(
      z.object({
        wid: zId,
        name: groupName,
        description: groupDescription.optional(),
        uids: groupUids.optional(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const group = unwrapOrThrow(
        await createGroup(context.db, context.platform, context.workspace, input),
        groupErrors
      );
      return {
        id: group.id,
        name: group.name,
        description: group.description,
        uids: [...new Set(input.uids ?? [])],
      };
    }),

  /** Updates a group; given `uids` replace its members. */
  update: authedProcedure
    .input(
      z.object({
        wid: zId,
        id: zId,
        name: groupName.optional(),
        description: groupDescription.nullish(),
        uids: groupUids.optional(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) => {
      const { wid, id, ...changes } = input;
      unwrapOrThrow(await updateGroup(context.db, context.platform, wid, id, changes), groupErrors);
    }),

  delete: authedProcedure
    .input(z.object({ wid: zId, id: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(WorkspaceSettingsManagePermission))
    .handler(async ({ context, input }) =>
      deleteGroup(context.db, context.platform, await loadGroup(context, input.id))
    ),
};
