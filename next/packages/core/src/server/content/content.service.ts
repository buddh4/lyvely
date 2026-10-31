import { and, asc, desc, eq, gte, isNull, lt, lte, notInArray } from 'drizzle-orm';
import type { z } from 'zod';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import type { EventDefinition } from '../platform/events';
import type { SessionUser } from '../rpc/context';
import type { ProfileContext } from '../rpc/procedures';
import {
  canSee,
  roleLevel,
  roleOfLevel,
  type ContentChangeAction,
  type ContentChangedEvent,
  type ContentModel,
  type ContentTypeDefinition,
  type ProfileRole,
  type StreamPage,
  type StreamState,
} from '@/shared';
import {
  ContentCreatedEvent,
  ContentDeletedEvent,
  ContentUpdatedEvent,
  type ContentEventPayload,
} from './content.events';
import { content, type ContentRow } from './content.tables';

type WriteContext = ProfileContext & { user: SessionUser };

/** Maps a flat row to the nested shape clients use. */
export function toContentModel<TType extends string = string, TConfig = unknown, TState = unknown>(
  row: ContentRow
): ContentModel<TType, TConfig, TState> {
  return {
    id: row.id,
    oid: row.oid,
    pid: row.pid,
    type: row.type as TType,
    content: { title: row.title, text: row.text },
    meta: {
      createdBy: row.createdBy,
      createdAs: { type: 'user', authorId: row.createdBy },
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      parentId: row.parentId,
      streamSort: row.streamAt.getTime(),
      visibility: row.visibility,
      archived: false,
    },
    tagIds: [],
    config: row.config as TConfig,
    state: row.state as TState,
  };
}

/** Finds non-deleted content of a profile, optionally restricted to one type. */
export async function findContent(
  db: Db,
  pid: string,
  cid: string,
  type?: string
): Promise<ContentRow | undefined> {
  const [row] = await db
    .select()
    .from(content)
    .where(
      and(
        eq(content.id, cid),
        eq(content.pid, pid),
        isNull(content.deletedAt),
        type ? eq(content.type, type) : undefined
      )
    )
    .limit(1);
  return row;
}

export async function listContent(
  db: Db,
  options: { pid: string; role: ProfileRole; type?: string; before?: Date; limit: number }
): Promise<ContentModel[]> {
  const rows = await db
    .select()
    .from(content)
    .where(
      and(
        eq(content.pid, options.pid),
        isNull(content.deletedAt),
        gte(content.visibility, roleLevel(options.role)),
        options.type ? eq(content.type, options.type) : undefined,
        options.before ? lt(content.streamAt, options.before) : undefined
      )
    )
    .orderBy(desc(content.streamAt), desc(content.id))
    .limit(options.limit);
  return rows.map((row) => toContentModel(row));
}

export interface StreamQuery {
  pid: string;
  role: ProfileRole;
  /** Children of this content; root content if `null`. */
  parentId: string | null;
  state: StreamState;
  batchSize: number;
}

/**
 * Loads older stream entries than `state.tail`, newest first. The first page also sets the head, so a later
 * `loadStreamHead` only returns newer entries.
 */
export async function loadStreamTail(db: Db, query: StreamQuery): Promise<StreamPage> {
  const { tail, tailIds } = query.state;
  const rows = await db
    .select()
    .from(content)
    .where(
      and(
        streamConditions(query),
        tail !== undefined ? lte(content.streamAt, new Date(tail)) : undefined,
        tailIds?.length ? notInArray(content.id, tailIds) : undefined
      )
    )
    .orderBy(desc(content.streamAt), desc(content.id))
    .limit(query.batchSize);

  const models = rows.map((row) => toContentModel(row));
  const state: StreamState = { ...query.state };
  const last = models.at(-1);
  const first = models.at(0);
  if (last && first) {
    state.tail = last.meta.streamSort;
    state.tailIds = models.filter((m) => m.meta.streamSort === state.tail).map((m) => m.id);
    if (!state.headIds?.length) {
      state.head = first.meta.streamSort;
      state.headIds = models.filter((m) => m.meta.streamSort === state.head).map((m) => m.id);
    }
  }

  const hasMore = models.length === query.batchSize;
  state.isEnd = !hasMore;
  return { models, state, hasMore };
}

/** Loads entries newer than `state.head`, newest first. */
export async function loadStreamHead(db: Db, query: StreamQuery): Promise<StreamPage> {
  const { head, headIds } = query.state;
  const rows = await db
    .select()
    .from(content)
    .where(
      and(
        streamConditions(query),
        head !== undefined ? gte(content.streamAt, new Date(head)) : undefined,
        headIds?.length ? notInArray(content.id, headIds) : undefined
      )
    )
    .orderBy(asc(content.streamAt), asc(content.id))
    .limit(query.batchSize);

  const models = rows.reverse().map((row) => toContentModel(row));
  const state: StreamState = { ...query.state };
  const first = models.at(0);
  if (first) {
    state.head = first.meta.streamSort;
    state.headIds = models.filter((m) => m.meta.streamSort === state.head).map((m) => m.id);
  }
  return { models, state, hasMore: models.length === query.batchSize };
}

function streamConditions(query: StreamQuery) {
  return and(
    eq(content.pid, query.pid),
    isNull(content.deletedAt),
    gte(content.visibility, roleLevel(query.role)),
    query.parentId ? eq(content.parentId, query.parentId) : isNull(content.parentId)
  );
}

export type CreateContentFailure = 'parent_not_found';

/** Creates content, as a reply if `parentId` is given. The parent must be visible content of the same profile. */
export async function createContent<TType extends string, TConfig, TState, TCreate extends z.ZodType>(
  context: WriteContext,
  definition: ContentTypeDefinition<TType, TConfig, TState, TCreate>,
  input: z.output<TCreate>,
  parentId?: string
): Promise<Result<ContentModel<TType, TConfig, TState>, CreateContentFailure>> {
  if (parentId) {
    const parent = await findContent(context.db, context.profile.id, parentId);
    if (!parent || !canSee(context.role, roleOfLevel(parent.visibility))) return fail('parent_not_found');
  }

  const parts = definition.build(input);
  const [row] = await context.db
    .insert(content)
    .values({
      pid: context.profile.id,
      oid: context.profile.oid,
      type: definition.type,
      title: parts.title ?? null,
      text: parts.text ?? null,
      config: parts.config,
      state: parts.state,
      visibility: roleLevel(definition.visibility ?? 'member'),
      createdBy: context.user.id,
      parentId: parentId ?? null,
      // Milliseconds, like the stream cursor; the column default would store microseconds.
      streamAt: new Date(),
    })
    .returning();
  if (!row) throw new Error('Content insert returned no row');

  await afterWrite(context, 'created', row);
  return ok(toContentModel(row));
}

export async function updateContent<TType extends string, TConfig, TState, TUpdate extends z.ZodType>(
  context: WriteContext,
  definition: ContentTypeDefinition<TType, TConfig, TState, z.ZodType, TUpdate>,
  row: ContentRow,
  input: z.output<TUpdate>
): Promise<ContentModel<TType, TConfig, TState>> {
  return setContentParts(context, row, definition.applyUpdate(toContentModel(row), input));
}

/**
 * Writes changed parts of content, e.g. `state` from a domain procedure, and notifies events and live clients.
 */
export async function setContentParts<TType extends string, TConfig, TState>(
  context: WriteContext,
  row: ContentRow,
  changes: Partial<{ title: string | null; text: string | null; config: TConfig; state: TState }>
): Promise<ContentModel<TType, TConfig, TState>> {
  const [updated] = await context.db.update(content).set(changes).where(eq(content.id, row.id)).returning();
  if (!updated) throw new Error('Content update returned no row');

  await afterWrite(context, 'updated', updated);
  return toContentModel(updated);
}

/** Soft-deletes content. */
export async function deleteContent(context: WriteContext, row: ContentRow): Promise<void> {
  const [deleted] = await context.db
    .update(content)
    .set({ deletedAt: new Date() })
    .where(eq(content.id, row.id))
    .returning();
  await afterWrite(context, 'deleted', deleted ?? row);
}

const events: Record<ContentChangeAction, EventDefinition<ContentEventPayload>> = {
  created: ContentCreatedEvent,
  updated: ContentUpdatedEvent,
  deleted: ContentDeletedEvent,
};

async function afterWrite(context: WriteContext, action: ContentChangeAction, row: ContentRow) {
  const model = toContentModel(row);
  context.platform.live.publishProfileEvent<ContentChangedEvent>({
    kind: 'content.changed',
    action,
    pid: row.pid,
    cid: row.id,
    contentType: row.type,
    visibility: roleOfLevel(row.visibility),
    model: action === 'deleted' ? null : model,
  });
  await context.platform.events.emit(events[action], { db: context.db, model, actor: context.user });
}
