import { ORPCError } from '@orpc/server';
import { and, eq, gte, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { roleLevel, type EntityDNF, type EntitySubscription, type LiveEntityModels, type LiveEntityTable } from '@/shared';
import { content } from '../content/content.tables';
import { toContentModel } from '../content/content.service';
import { workspaces } from '../workspaces/workspaces.tables';
import { getWorkspaceAccess, toWorkspaceModel } from '../workspaces/workspaces.service';
import type { SessionContext } from '../rpc/procedures';

/** Column names come exclusively from the server allowlist; values remain SQL parameters. */
function whereDNF(filter: EntityDNF, columns: Record<string, AnyPgColumn>): SQL {
  return or(...filter.map((clause) => and(...Object.entries(clause).map(([field, value]) => {
    const column = columns[field];
    if (!column) throw new ORPCError('BAD_REQUEST', { message: `Unsupported entity filter field: ${field}` });
    const values = Array.isArray(value) ? value : [value];
    const nonNull = values.filter((item) => item !== null);
    return or(values.includes(null) ? isNull(column) : undefined,
      nonNull.length ? inArray(column, nonNull) : undefined) ?? sql`false`;
  })) ?? sql`true`)) ?? sql`false`;
}

const contentColumns = { id: content.id, wid: content.wid, type: content.type, visibility: content.visibility,
  parentId: content.parentId, createdBy: content.createdBy };
const workspaceColumns = { id: workspaces.id, type: workspaces.type, visibility: workspaces.visibility,
  handle: workspaces.handle, ownerId: workspaces.ownerId };

export async function loadEntitySnapshot(
  context: SessionContext, input: EntitySubscription
): Promise<LiveEntityModels[LiveEntityTable][]> {
  const access = await getWorkspaceAccess(context.db, input.wid, context.user);
  if (!access) return [];
  if (input.table === 'workspaces') {
    const rows = await context.db.select().from(workspaces).where(and(eq(workspaces.id, input.wid),
      whereDNF(input.filter ?? [{}], workspaceColumns)));
    return rows.map((row) => toWorkspaceModel(context.platform, row, access.role));
  }
  const rows = await context.db.select().from(content).where(and(
    eq(content.wid, input.wid), isNull(content.deletedAt),
    gte(content.visibility, roleLevel(access.role)), whereDNF(input.filter ?? [{}], contentColumns)
  )).orderBy(content.id).limit(1001);
  if (rows.length > 1000) throw new ORPCError('BAD_REQUEST', { message: 'Live filter exceeds 1000 entities; narrow the filter' });
  return rows.map((row) => toContentModel(row));
}
