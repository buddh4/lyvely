import { z } from 'zod';
import { TagsManagePermission, zId } from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import {
  authedProcedure,
  publicProcedure,
  requirePermission,
  requireWorkspace,
} from '../rpc/procedures';
import { createTag, listTags, updateTag } from './tags.service';

const fields = {
  name: z.string().trim().min(1).max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  description: z.string().trim().max(200).nullish(),
};

export const tagsRouter = {
  /** All tags of a workspace, archived ones included. */
  list: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(({ context }) => listTags(context.db, context.workspace.id)),

  create: authedProcedure
    .input(z.object({ wid: zId, ...fields }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(TagsManagePermission))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(await createTag(context.db, context.platform, context.workspace, input), {
        name_taken: { code: 'CONFLICT', message: 'A tag with this name exists' },
      })
    ),

  update: authedProcedure
    .input(
      z.object({
        wid: zId,
        id: zId,
        ...z.object(fields).partial().shape,
        archived: z.boolean().optional(),
      })
    )
    .use(requireWorkspace(), (input) => input.wid)
    .use(requirePermission(TagsManagePermission))
    .handler(async ({ context, input }) => {
      const { wid, id, ...changes } = input;
      return unwrapOrThrow(await updateTag(context.db, context.platform, wid, id, changes), {
        not_found: { code: 'NOT_FOUND', message: 'Tag not found' },
        name_taken: { code: 'CONFLICT', message: 'A tag with this name exists' },
      });
    }),
};
