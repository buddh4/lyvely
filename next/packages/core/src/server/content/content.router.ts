import { z } from 'zod';
import {
  authedProcedure,
  publicProcedure,
  requirePermission,
  requireWorkspace,
} from '../rpc/procedures';
import { unwrapOrThrow } from '../rpc/errors';
import { CONTENT_ROLES, ContentAssignPermission, ContentManagePermission, zId } from '@/shared';
import { requireContent } from './content.middleware';
import {
  loadStreamHead,
  loadStreamTail,
  setContentParts,
  setContentPermission,
  setContentPermissionGroups,
  setContentRelation,
  toContentModel,
} from './content.service';

const relationInput = z.object({
  wid: zId,
  cid: zId,
  uid: zId,
  role: z.enum(['manager', 'assignee']),
});
const relationErrors = {
  not_member: { code: 'BAD_REQUEST', message: 'Not a member of this workspace' },
} as const;

const streamState = z.object({
  head: z.number().optional(),
  headIds: z.array(zId).max(100).optional(),
  tail: z.number().optional(),
  tailIds: z.array(zId).max(100).optional(),
  isEnd: z.boolean().optional(),
});

export const contentRouter = {
  /**
   * Pages through the workspace stream: visible content of all types, newest first. `tail` loads older entries,
   * `head` newer ones; pass the returned `state` back to continue.
   */
  stream: publicProcedure
    .input(
      z.object({
        wid: zId,
        /** Children of this content; root content if omitted. */
        parentId: zId.optional(),
        /** Only content with any of these tags. */
        tagIds: z.array(zId).max(20).optional(),
        /** Only archived content instead of only content that isn't archived. */
        archived: z.boolean().optional(),
        direction: z.enum(['tail', 'head']).default('tail'),
        state: streamState.default({}),
        batchSize: z.number().int().min(1).max(100).default(25),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context, input }) => {
      const query = { ...input, parentId: input.parentId ?? null, role: context.role };
      return input.direction === 'head'
        ? loadStreamHead(context.db, query)
        : loadStreamTail(context.db, query);
    }),

  /** Any visible content of the workspace, regardless of its type. */
  get: publicProcedure
    .input(z.object({ wid: zId, cid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('read'), (input) => input.cid)
    .handler(({ context }) => toContentModel(context.content)),

  /** Archives content of any type. Needs the same rights as editing it. */
  archive: authedProcedure
    .input(z.object({ wid: zId, cid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('write'), (input) => input.cid)
    .handler(({ context }) =>
      setContentParts(context, context.content, { archivedAt: new Date() })
    ),

  restore: authedProcedure
    .input(z.object({ wid: zId, cid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('write'), (input) => input.cid)
    .handler(({ context }) => setContentParts(context, context.content, { archivedAt: null })),

  /** Makes a member a manager or assignee of content of any type, see `contentRole`. */
  assign: authedProcedure
    .input(relationInput)
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('read'), (input) => input.cid)
    .use(requirePermission(ContentAssignPermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setContentRelation(context, context.content, input.uid, input.role, true),
        relationErrors
      )
    ),

  unassign: authedProcedure
    .input(relationInput)
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('read'), (input) => input.cid)
    .use(requirePermission(ContentAssignPermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setContentRelation(context, context.content, input.uid, input.role, false),
        relationErrors
      )
    ),

  /** Grants a content permission to another role for this content only; `null` returns to the workspace setting. */
  setPermission: authedProcedure
    .input(
      z.object({
        wid: zId,
        cid: zId,
        permission: z.string(),
        role: z.enum(CONTENT_ROLES).nullable(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('read'), (input) => input.cid)
    .use(requirePermission(ContentManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setContentPermission(context, context.content, input.permission, input.role),
        {
          unknown_permission: { code: 'NOT_FOUND', message: 'Unknown content permission' },
          invalid_role: {
            code: 'BAD_REQUEST',
            message: `Permission ${input.permission} can't be granted to ${input.role}`,
          },
        }
      )
    ),

  /** Grants a content permission to member groups for this content only; `null` returns to the workspace setting. */
  setPermissionGroups: authedProcedure
    .input(
      z.object({
        wid: zId,
        cid: zId,
        permission: z.string(),
        groupIds: z.array(zId).max(50).nullable(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('read'), (input) => input.cid)
    .use(requirePermission(ContentManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setContentPermissionGroups(
          context,
          context.content,
          input.permission,
          input.groupIds
        ),
        {
          unknown_permission: { code: 'NOT_FOUND', message: 'Unknown content permission' },
          unknown_group: { code: 'BAD_REQUEST', message: 'Unknown group' },
        }
      )
    ),
};
