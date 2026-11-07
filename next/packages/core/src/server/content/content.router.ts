import { z } from 'zod';
import { authedProcedure, publicProcedure, requireWorkspace } from '../rpc/procedures';
import { zId } from '@/shared';
import { requireContent } from './content.middleware';
import { loadStreamHead, loadStreamTail, setContentParts, toContentModel } from './content.service';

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
      return input.direction === 'head' ? loadStreamHead(context.db, query) : loadStreamTail(context.db, query);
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
    .handler(({ context }) => setContentParts(context, context.content, { archivedAt: new Date() })),

  restore: authedProcedure
    .input(z.object({ wid: zId, cid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .use(requireContent('write'), (input) => input.cid)
    .handler(({ context }) => setContentParts(context, context.content, { archivedAt: null })),
};
