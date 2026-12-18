import { ORPCError } from '@orpc/server';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import {
  canSee,
  hasRole,
  roleOfLevel,
  zId,
  type LiveEntityName,
  type LiveModel,
  type WorkspaceRole,
} from '@/shared';
import {
  defineLiveEntity,
  defineLiveScope,
  type DefaultLiveEntityName,
  type LiveChange,
  type LiveEntityDefinition,
  type LiveScopes,
  type LiveViewer,
  type ToModel,
} from '../live/live-entity';
import { getWorkspaceAccess, listMembershipAccess, toWorkspaceModel } from './workspaces.service';
import { workspaces, type WorkspaceRow } from './workspaces.tables';

/**
 * Whether a change may alter the viewer's access to a workspace: any of their memberships, as one in the workspace's
 * organization counts too, a follow of the workspace, or its visibility or organization.
 */
export function affectsWorkspaceAccess(
  change: LiveChange,
  wid: string,
  viewer: LiveViewer
): boolean {
  const rows = [change.previous, change.current];
  if (change.table === 'memberships') {
    return rows.some((row) => row?.uid === viewer.user?.id);
  }
  if (change.table === 'follows') {
    return rows.some((row) => row?.wid === wid && row.uid === viewer.user?.id);
  }
  if (change.table === 'workspaces') {
    const { previous, current } = change;
    return (
      rows.some((row) => row?.id === wid) &&
      (previous?.visibility !== current?.visibility || previous?.oid !== current?.oid)
    );
  }
  return false;
}

/** Whether a change of group memberships concerns the viewer in the workspace `wid`, or in any if `wid` is unset. */
function affectsViewerGroups(change: LiveChange, viewer: LiveViewer, wid?: string): boolean {
  if (change.table !== 'member_group_members') return false;
  return [change.previous, change.current].some(
    (row) => row?.uid === viewer.user?.id && (!wid || row?.wid === wid)
  );
}

/** Access to one workspace, as a scope of the workspace itself or of rows belonging to it. */
export const workspaceAccessScope = {
  params: z.object({ wid: zId }),
  async authorize(
    { db, user, platform }: LiveViewer,
    { wid }: { wid: string }
  ): Promise<WorkspaceRole | null> {
    return (await getWorkspaceAccess(db, wid, user, platform.config.visitors))?.role ?? null;
  },
  partition: ({ wid }: { wid: string }) => wid,
  revalidate: {
    tables: ['memberships', 'follows', 'workspaces'],
    when: (change: LiveChange, { wid }: { wid: string }, viewer: LiveViewer) =>
      affectsWorkspaceAccess(change, wid, viewer),
  },
};

type WorkspaceScopedTable = PgTable & {
  wid: AnyPgColumn;
  $inferSelect: { id: string; wid: string };
};

type WorkspaceLiveFilter =
  | { where?: undefined; matches?: undefined }
  | {
      /** Extra SQL filter combined with `eq(table.wid, wid)` via `AND`. Must be paired with `matches`. */
      where(params: { wid: string }, role: WorkspaceRole): SQL;
      /** Extra live-change matcher combined with `values.wid === wid` via `&&`. Must be paired with `where`. */
      matches(
        values: Readonly<Record<string, unknown>>,
        params: { wid: string },
        role: WorkspaceRole
      ): boolean;
    };

export type WorkspaceLiveEntityOptions<
  TTable extends WorkspaceScopedTable,
  TName extends LiveEntityName = DefaultLiveEntityName<TTable>,
> = Omit<
  LiveEntityDefinition<TTable['$inferSelect'], LiveModel<TName>>,
  'name' | 'table' | 'scopes' | 'partitionField' | 'toModel'
> & {
  /** Defaults to the Drizzle table's SQL name (`getTableName(table)`). */
  name?: TName;
  table: TTable;
  /** Minimum workspace role required to subscribe. Defaults to any role that can access the workspace. */
  minRole?: WorkspaceRole;
  toModel: ToModel<TTable['$inferSelect'], LiveModel<TName>>;
} & WorkspaceLiveFilter;

/**
 * Defines a live entity whose rows belong to a workspace (`wid` column) and are synced via a `workspace` scope.
 */
export function defineWorkspaceLiveEntity<
  TTable extends WorkspaceScopedTable,
  TName extends LiveEntityName = DefaultLiveEntityName<TTable>,
>(
  options: WorkspaceLiveEntityOptions<TTable, TName>
): LiveEntityDefinition<TTable['$inferSelect'], LiveModel<TName>> {
  const { table, minRole, accessColumns = [], where, matches, ...rest } = options;
  if (Boolean(where) !== Boolean(matches)) {
    throw new Error('defineWorkspaceLiveEntity requires `where` and `matches` together');
  }
  const cols = accessColumns.includes('wid') ? accessColumns : (['wid', ...accessColumns] as const);

  return defineLiveEntity<TTable, TName>({
    ...rest,
    table,
    accessColumns: cols,
    partitionField: 'wid',
    scopes: {
      workspace: defineLiveScope({
        ...workspaceAccessScope,
        async authorize(
          viewer: LiveViewer,
          params: { wid: string }
        ): Promise<WorkspaceRole | null> {
          const role = await workspaceAccessScope.authorize(viewer, params);
          if (!role) return null;
          return !minRole || hasRole(role, minRole) ? role : null;
        },
        where: (params, role) => {
          const byWorkspace = eq(table.wid, params.wid);
          return where ? and(byWorkspace, sql`(${where(params, role)})`)! : byWorkspace;
        },
        matches: (values, params, role) =>
          values.wid === params.wid && (!matches || matches(values, params, role)),
      }),
    } as LiveScopes<TName, TTable['$inferSelect'], LiveModel<TName>>,
  });
}

export const workspacesLive = defineLiveEntity({
  table: workspaces,
  accessColumns: ['visibility', 'oid'],
  partitionField: 'id',
  scopes: {
    /** The workspaces the viewer is a member of, with their role and member groups in each. */
    mine: defineLiveScope({
      params: z.object({}),
      async authorize({ db, user }) {
        if (!user) throw new ORPCError('UNAUTHORIZED');
        return listMembershipAccess(db, user.id);
      },
      where: (_, access) => (access.size ? inArray(workspaces.id, [...access.keys()]) : sql`false`),
      matches: (values, _, access) => access.has(values.id as string),
      revalidate: {
        tables: ['memberships', 'member_group_members'],
        when: (change, _, viewer) =>
          change.table === 'memberships'
            ? [change.previous, change.current].some((row) => row?.uid === viewer.user?.id)
            : affectsViewerGroups(change, viewer),
      },
      toModel: (row: WorkspaceRow, access, viewer) => {
        const { role, groupIds } = access.get(row.id) ?? { role: 'user' as const, groupIds: [] };
        return toWorkspaceModel(viewer.platform, row, role, groupIds);
      },
    }),
    /** One workspace, if the viewer may see it, with the viewer's role and member groups in it. */
    workspace: defineLiveScope({
      ...workspaceAccessScope,
      async authorize({ db, user, platform }: LiveViewer, { wid }: { wid: string }) {
        const access = await getWorkspaceAccess(db, wid, user, platform.config.visitors);
        return access && { role: access.role, groupIds: access.groupIds };
      },
      revalidate: {
        tables: [...workspaceAccessScope.revalidate.tables, 'member_group_members'],
        when: (change: LiveChange, { wid }: { wid: string }, viewer: LiveViewer) =>
          affectsWorkspaceAccess(change, wid, viewer) || affectsViewerGroups(change, viewer, wid),
      },
      where: ({ wid }) => eq(workspaces.id, wid),
      matches: (values, { wid }, access) =>
        values.id === wid && canSee(access.role, roleOfLevel(values.visibility as number)),
      toModel: (row: WorkspaceRow, access, viewer) =>
        toWorkspaceModel(viewer.platform, row, access.role, access.groupIds),
    }),
  },
});
