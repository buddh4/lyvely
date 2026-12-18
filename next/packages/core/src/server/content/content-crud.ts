import { z } from 'zod';
import { unwrapOrThrow } from '../rpc/errors';
import {
  authedProcedure,
  publicProcedure,
  requireFeature,
  requirePermission,
  requireWorkspace,
} from '../rpc/procedures';
import { zId, type ContentModel, type ContentTypeDefinition } from '@/shared';
import { requireContent, type ContentAction } from './content.middleware';
import {
  createContent,
  deleteContent,
  listContent,
  toContentModel,
  updateContent,
} from './content.service';

const contentRef = z.object({ wid: zId, cid: zId });
/** Tag names; missing tags are created for those who may manage tags, and left out for others. */
const tagNames = z.array(z.string().trim().min(1).max(50)).max(20).optional();

// Zod can't resolve the keys of an object whose shape holds a generic schema, so generic code reads the input
// through these types. Clients still see the concrete schemas.
type Ref = { wid: string; cid: string };

/**
 * Base for a content type's domain procedures, e.g. `polls.vote`. Takes `{ wid, cid, ...shape }` as input, loads
 * the content into `context.content` and checks the type's feature and the access rule for `action`.
 */
export function contentProcedure<TShape extends z.ZodRawShape>(
  definition: ContentTypeDefinition,
  action: ContentAction,
  shape: TShape
) {
  return authedProcedure
    .input(contentRef.extend(shape))
    .use(requireWorkspace(), (input) => (input as Ref).wid)
    .use(requireFeature(definition.feature))
    .use(requireContent(action, definition.type), (input) => (input as Ref).cid);
}

/**
 * Generates `create`, `update`, `delete`, `get` and `list` procedures for a content type.
 *
 * Every write emits a server-side content event, and clients syncing the content receive it through `live.sync`,
 * so modules need no live-update code for basic CRUD. Spread the result into a module router next to the type's domain procedures.
 */
export function contentCrud<
  TType extends string,
  TConfig,
  TState,
  TCreate extends z.ZodType,
  TUpdate extends z.ZodType,
>(definition: ContentTypeDefinition<TType, TConfig, TState, TCreate, TUpdate>) {
  type Model = ContentModel<TType, TConfig, TState>;

  return {
    create: authedProcedure
      .input(z.object({ wid: zId, parentId: zId.optional(), data: definition.create, tagNames }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(definition.feature))
      .use(requirePermission(definition.permissions.create))
      .handler(async ({ context, input }) => {
        const data = (input as { data: z.output<TCreate> }).data;
        return unwrapOrThrow(
          await createContent(context, definition, data, input.parentId, input.tagNames),
          {
            parent_not_found: { code: 'NOT_FOUND', message: 'Parent content not found' },
          }
        );
      }),

    update: contentProcedure(definition, 'write', { data: definition.update, tagNames }).handler(
      ({ context, input }) => {
        const { data, tagNames } = input as { data: z.output<TUpdate>; tagNames?: string[] };
        return updateContent(context, definition, context.content, data, tagNames);
      }
    ),

    delete: contentProcedure(definition, 'delete', {}).handler(({ context }) =>
      deleteContent(context, context.content)
    ),

    get: publicProcedure
      .input(contentRef)
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(definition.feature))
      .use(requireContent('read', definition.type), (input) => input.cid)
      .handler(({ context }): Model => toContentModel(context.content)),

    list: publicProcedure
      .input(
        z.object({
          wid: zId,
          before: z.coerce.date().optional(),
          limit: z.number().int().min(1).max(100).default(50),
        })
      )
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(definition.feature))
      .handler(
        async ({ context, input }) =>
          (await listContent(context.db, {
            ...input,
            role: context.role,
            type: definition.type,
          })) as Model[]
      ),
  };
}
