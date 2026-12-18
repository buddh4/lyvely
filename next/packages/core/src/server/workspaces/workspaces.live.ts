import { ORPCError } from '@orpc/server';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { canSee, roleOfLevel, zId, type WorkspaceRole } from '@/shared';
import {
  defineLiveEntity,
  defineLiveScope,
  type LiveChange,
  type LiveViewer,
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

export const workspacesLive = defineLiveEntity({
  name: 'workspaces',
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
