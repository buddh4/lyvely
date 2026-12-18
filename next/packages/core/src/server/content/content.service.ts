import {
  and,
  arrayOverlaps,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { z } from 'zod';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import type { EventDefinition } from '../platform/events';
import type { SessionUser } from '../rpc/context';
import type { WorkspaceContext } from '../rpc/procedures';
import {
  canSee,
  roleLevel,
  roleOfLevel,
  isGrantable,
  type ContentChangeAction,
  type ContentModel,
  type ContentRole,
  TagsManagePermission,
  type ContentTypeDefinition,
  type WorkspaceRole,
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
import { memberships } from '../workspaces/workspaces.tables';
import { areGroupsOf, grantsGroup, withoutGroup } from '../workspaces/groups.service';
import { resolveTagIds } from '../tags/tags.service';
import { can } from '../rpc/procedures';

type WriteContext = WorkspaceContext & { user: SessionUser };

/** Maps a flat row to the nested shape clients use. */
export function toContentModel<TType extends string = string, TConfig = unknown, TState = unknown>(
  row: ContentRow
): ContentModel<TType, TConfig, TState> {
  return {
    id: row.id,
    oid: row.oid,
    wid: row.wid,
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
      archived: !!row.archivedAt,
      childCount: row.childCount,
      sortOrder: row.sortOrder,
      managerIds: row.managerIds,
      assigneeIds: row.assigneeIds,
      permissions: row.permissions,
      permissionGroups: row.permissionGroups,
    },
    tagIds: row.tagIds,
    config: row.config as TConfig,
    state: row.state as TState,
  };
}

export async function findContent(
  db: Db,
  wid: string,
  cid: string,
  type?: string
): Promise<ContentRow | undefined> {
  const [row] = await db
    .select()
    .from(content)
    .where(
      and(
        eq(content.id, cid),
        eq(content.wid, wid),
        isNull(content.deletedAt),
        type ? eq(content.type, type) : undefined
      )
    )
    .limit(1);
  return row;
}

export async function listContent(
  db: Db,
  options: { wid: string; role: WorkspaceRole; type?: string; before?: Date; limit: number }
): Promise<ContentModel[]> {
  const rows = await db
    .select()
    .from(content)
    .where(
      and(
        eq(content.wid, options.wid),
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
  wid: string;
  role: WorkspaceRole;
  parentId: string | null;
  /** Only content with any of these tags. */
  tagIds?: string[];
  /** Only archived content instead of only content that isn't archived. */
  archived?: boolean;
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
    eq(content.wid, query.wid),
    isNull(content.deletedAt),
    gte(content.visibility, roleLevel(query.role)),
    query.parentId ? eq(content.parentId, query.parentId) : isNull(content.parentId),
    query.tagIds?.length ? arrayOverlaps(content.tagIds, query.tagIds) : undefined,
    query.archived ? isNotNull(content.archivedAt) : isNull(content.archivedAt)
  );
}

type CreateContentFailure = 'parent_not_found';

/** Creates content, as a reply if `parentId` is given. The parent must be visible content of the same workspace. */
export async function createContent<
  TType extends string,
  TConfig,
  TState,
  TCreate extends z.ZodType,
>(
  context: WriteContext,
  definition: ContentTypeDefinition<TType, TConfig, TState, TCreate>,
  input: z.output<TCreate>,
  parentId?: string,
  tagNames: string[] = []
): Promise<Result<ContentModel<TType, TConfig, TState>, CreateContentFailure>> {
  if (parentId) {
    const parent = await findContent(context.db, context.workspace.id, parentId);
    if (!parent || !canSee(context.role, roleOfLevel(parent.visibility))) {
      return fail('parent_not_found');
    }
  }

  const parts = definition.build(input);
  const tagIds = await resolveTagIds(
    context.db,
    context.platform,
    context.workspace,
    tagNames,
    can(context, TagsManagePermission)
  );
  const row = await context.db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(content)
      .values({
        wid: context.workspace.id,
        oid: context.workspace.oid,
        type: definition.type,
        title: parts.title ?? null,
        text: parts.text ?? null,
        config: parts.config,
        state: parts.state,
        visibility: roleLevel(definition.visibility ?? 'member'),
        createdBy: context.user.id,
        parentId: parentId ?? null,
        tagIds,
        // Milliseconds, like the stream cursor; the column default would store microseconds.
        streamAt: new Date(),
      })
      .returning();
    if (!inserted) throw new Error('Content insert returned no row');

    if (parentId) {
      await changeChildCount(tx, parentId, 1);
    }
    return inserted;
  });

  await afterWrite(context, 'created', row);
  return ok(toContentModel(row));
}

export async function updateContent<
  TType extends string,
  TConfig,
  TState,
  TUpdate extends z.ZodType,
>(
  context: WriteContext,
  definition: ContentTypeDefinition<TType, TConfig, TState, z.ZodType, TUpdate>,
  row: ContentRow,
  input: z.output<TUpdate>,
  tagNames?: string[]
): Promise<ContentModel<TType, TConfig, TState>> {
  const changes = definition.applyUpdate(toContentModel(row), input);
  if (!tagNames) return setContentParts(context, row, changes);
  const tagIds = await resolveTagIds(
    context.db,
    context.platform,
    context.workspace,
    tagNames,
    can(context, TagsManagePermission)
  );
  return setContentParts(context, row, { ...changes, tagIds });
}

/**
 * Writes changed parts of content, e.g. `state` from a domain procedure, and notifies events and live clients.
 */
export async function setContentParts<TType extends string, TConfig, TState>(
  context: WriteContext,
  row: ContentRow,
  changes: Partial<{
    title: string | null;
    text: string | null;
    config: TConfig;
    state: TState;
    tagIds: string[];
    archivedAt: Date | null;
    managerIds: string[];
    assigneeIds: string[];
    permissions: Record<string, ContentRole>;
    permissionGroups: Record<string, string[]>;
  }>
): Promise<ContentModel<TType, TConfig, TState>> {
  const [updated] = await context.db
    .update(content)
    .set(changes)
    .where(eq(content.id, row.id))
    .returning();
  if (!updated) throw new Error('Content update returned no row');

  await afterWrite(context, 'updated', updated);
  return toContentModel(updated);
}

/** Soft-deletes content. */
export async function deleteContent(context: WriteContext, row: ContentRow): Promise<void> {
  const deleted = await context.db.transaction(async (tx) => {
    const [updated] = await tx
      .update(content)
      .set({ deletedAt: new Date() })
      .where(and(eq(content.id, row.id), isNull(content.deletedAt)))
      .returning();

    if (updated?.parentId) {
      await changeChildCount(tx, updated.parentId, -1);
    }
    return updated;
  });
  await afterWrite(context, 'deleted', deleted ?? row);
}

/** Changes a parent's reply count. A reply doesn't edit its parent, so `updatedAt` stays as it is. */
async function changeChildCount(db: Db, parentId: string, change: 1 | -1) {
  await db
    .update(content)
    .set({
      childCount: sql`${content.childCount} + ${change}`,
      updatedAt: sql`${content.updatedAt}`,
    })
    .where(eq(content.id, parentId));
}

const events: Record<ContentChangeAction, EventDefinition<ContentEventPayload>> = {
  created: ContentCreatedEvent,
  updated: ContentUpdatedEvent,
  deleted: ContentDeletedEvent,
};

async function afterWrite(context: WriteContext, action: ContentChangeAction, row: ContentRow) {
  const model = toContentModel(row);
  await context.platform.events.emit(events[action], {
    db: context.db,
    model,
    actor: context.user,
  });
}

export type ContentRoleAssignment = 'manager' | 'assignee';

/** Makes a member of the workspace a manager or assignee of content, or ends it. */
export async function setContentRelation(
  context: WriteContext,
  row: ContentRow,
  uid: string,
  relation: ContentRoleAssignment,
  assigned: boolean
): Promise<Result<ContentModel, 'not_member'>> {
  const [membership] = await context.db
    .select({ uid: memberships.uid })
    .from(memberships)
    .where(and(eq(memberships.wid, row.wid), eq(memberships.uid, uid)))
    .limit(1);
  if (assigned && !membership) return fail('not_member');

  const key = relation === 'manager' ? 'managerIds' : 'assigneeIds';
  const ids = row[key].filter((id) => id !== uid);
  return ok(await setContentParts(context, row, { [key]: assigned ? [...ids, uid] : ids }));
}

/** Sets the role of a content permission for this content only, or removes it with `null`. */
export async function setContentPermission(
  context: WriteContext,
  row: ContentRow,
  permissionId: string,
  role: ContentRole | null
): Promise<Result<ContentModel, 'unknown_permission' | 'invalid_role'>> {
  const permission = context.platform.getPermission(permissionId);
  if (permission?.type !== 'content') return fail('unknown_permission');
  if (role && !isGrantable(permission, role)) return fail('invalid_role');

  const { [permission.id]: _previous, ...others } = row.permissions;
  return ok(
    await setContentParts(context, row, {
      permissions: role ? { ...others, [permission.id]: role } : others,
    })
  );
}

/** Sets the member groups of a content permission for this content only, or removes them with `null`. */
export async function setContentPermissionGroups(
  context: WriteContext,
  row: ContentRow,
  permissionId: string,
  groupIds: string[] | null
): Promise<Result<ContentModel, 'unknown_permission' | 'unknown_group'>> {
  const permission = context.platform.getPermission(permissionId);
  if (permission?.type !== 'content') return fail('unknown_permission');
  if (groupIds && !(await areGroupsOf(context.db, row.wid, groupIds))) return fail('unknown_group');

  const { [permission.id]: _previous, ...others } = row.permissionGroups;
  const permissionGroups = groupIds
    ? { ...others, [permission.id]: [...new Set(groupIds)] }
    : others;
  return ok(await setContentParts(context, row, { permissionGroups }));
}

/** Takes a deleted member group out of the permission grants of its workspace's content. */
export async function removeGroupFromContent(
  db: Db,
  group: { id: string; wid: string }
): Promise<void> {
  const grants = sql`${content.permissionGroups}`;
  await db
    .update(content)
    .set({ permissionGroups: withoutGroup(grants, group.id) })
    .where(and(eq(content.wid, group.wid), grantsGroup(grants, group.id)));
}
