import { and, asc, eq, gte, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ORPCError } from '@orpc/server';
import {
  type WorkspaceRow,
  content,
  contentProcedure,
  publicProcedure,
  requireFeature,
  requireWorkspace,
  toContentModel,
  type ContentRow,
  type Db,
} from '@lyvely/core/server';
import {
  getTimingIds,
  toTimingId,
  useDayJsLocaleManager,
  type CalendarInterval,
} from '@lyvely/dates';
import {
  roleLevel,
  zId,
  type ContentTypeDefinition,
  type WorkspaceRole,
} from '@lyvely/core/shared';
import {
  CalendarPlanSortInput,
  type CalendarPlanConfig,
  type CalendarPlanEntry,
  type CalendarPlanSortResult,
} from '../shared';

/** Timing ids are computed in this locale, with the workspace's calendar rules on top. */
const TIMING_LOCALE = 'en';

/** Loads the locale timing ids need for weeks; call it in the `setup` of modules using them. */
export async function loadTimingLocale() {
  await useDayJsLocaleManager().loadLocale(TIMING_LOCALE);
}

/** The period of `interval` containing `date`, a `YYYY-MM-DD` day, in the workspace's calendar. */
export function workspaceTimingId(
  date: string,
  interval: CalendarInterval,
  workspace: WorkspaceRow
): string {
  return toTimingId(date, interval, TIMING_LOCALE, workspace.settings.calendar);
}

/** The periods of every interval containing `date`, in the workspace's calendar. */
export function workspaceTimingIds(date: string, workspace: WorkspaceRow): string[] {
  return getTimingIds(date, TIMING_LOCALE, workspace.settings.calendar);
}

const intervalOf = (row: ContentRow) => (row.config as CalendarPlanConfig).interval;

/** Visible entries of a content type in a workspace, in their hand-sorted order. */
export async function listPlanEntries(
  db: Db,
  query: { wid: string; type: string; role: WorkspaceRole; archived?: boolean }
): Promise<ContentRow[]> {
  return db
    .select()
    .from(content)
    .where(
      and(
        eq(content.wid, query.wid),
        eq(content.type, query.type),
        isNull(content.deletedAt),
        gte(content.visibility, roleLevel(query.role)),
        query.archived ? isNotNull(content.archivedAt) : isNull(content.archivedAt)
      )
    )
    .orderBy(sql`${content.sortOrder} asc nulls first`, asc(content.id));
}

/** An entry of a content type in a workspace, if it exists. */
export async function findPlanEntry(
  db: Db,
  query: { wid: string; type: string; id: string }
): Promise<ContentRow | undefined> {
  const [row] = await db
    .select()
    .from(content)
    .where(and(eq(content.id, query.id), eq(content.wid, query.wid), eq(content.type, query.type)));
  return row;
}

/**
 * Moves an entry into `interval`, right behind `attachTo` or to the top, and renumbers the interval. Returns the
 * new positions of all entries in the interval.
 */
export async function sortPlanEntry(
  db: Db,
  entry: ContentRow,
  interval: CalendarPlanConfig['interval'],
  attachTo?: ContentRow
): Promise<CalendarPlanSortResult[]> {
  const others = (
    await db
      .select()
      .from(content)
      .where(
        and(
          eq(content.wid, entry.wid),
          eq(content.type, entry.type),
          ne(content.id, entry.id),
          isNull(content.deletedAt),
          isNull(content.archivedAt)
        )
      )
      .orderBy(sql`${content.sortOrder} asc nulls first`, asc(content.id))
  ).filter((row) => intervalOf(row) === interval);

  const index = attachTo ? others.findIndex((row) => row.id === attachTo.id) + 1 : 0;
  const ordered = [...others.slice(0, index), entry, ...others.slice(index)];

  return db.transaction(async (tx) => {
    const result: CalendarPlanSortResult[] = [];
    for (const [sortOrder, row] of ordered.entries()) {
      const config =
        row.id === entry.id ? { ...(row.config as CalendarPlanConfig), interval } : row.config;
      if (row.sortOrder !== sortOrder || row.id === entry.id) {
        await tx.update(content).set({ sortOrder, config }).where(eq(content.id, row.id));
      }
      result.push({ id: row.id, sortOrder });
    }
    return result;
  });
}

/**
 * Procedures of a content type shown in a calendar plan: `plan` lists its entries, `sort` moves one.
 * Spread them into the module router next to `contentCrud`.
 */
export function calendarPlanProcedures<
  TType extends string,
  TConfig extends CalendarPlanConfig,
  TState,
>(definition: ContentTypeDefinition<TType, TConfig, TState>) {
  return {
    plan: publicProcedure
      .input(z.object({ wid: zId, archived: z.boolean().optional() }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(definition.feature))
      .handler(async ({ context, input }) => {
        const rows = await listPlanEntries(context.db, {
          ...input,
          type: definition.type,
          role: context.role,
        });
        return rows.map((row) => toContentModel(row) as CalendarPlanEntry<TType, TConfig, TState>);
      }),

    sort: contentProcedure(definition, 'write', CalendarPlanSortInput.shape).handler(
      async ({ context, input }) => {
        const { interval, attachToId } = input as z.infer<typeof CalendarPlanSortInput>;
        if (attachToId === context.content.id) return [];
        const attachTo = attachToId
          ? await findPlanEntry(context.db, {
              wid: context.workspace.id,
              type: definition.type,
              id: attachToId,
            })
          : undefined;
        if (attachToId && !attachTo) {
          throw new ORPCError('NOT_FOUND', { message: 'Entry to attach to not found' });
        }
        // Live clients learn about the new order through the changed rows.
        return sortPlanEntry(
          context.db,
          context.content,
          attachTo ? intervalOf(attachTo) : interval,
          attachTo
        );
      }
    ),
  };
}
