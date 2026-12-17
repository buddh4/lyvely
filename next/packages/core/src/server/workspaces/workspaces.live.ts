import { ORPCError } from '@orpc/server';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { canSee, roleOfLevel, zId, type WorkspaceRole } from '@/shared';
import { defineLiveEntity, defineLiveScope, type LiveChange, type LiveViewer } from '../live/live-entity';
import { getWorkspaceAccess, listMembershipRoles, toWorkspaceModel } from './workspaces.service';
import { workspaces, type WorkspaceRow } from './workspaces.tables';

/**
 * Whether a change may alter the viewer's access to a workspace: any of their memberships, as one in the workspace's
 * organization counts too, a follow of the workspace, or its visibility or organization.
 */
export function affectsWorkspaceAccess(change: LiveChange, wid: string, viewer: LiveViewer): boolean {
  const rows = [change.previous, change.current];
  if (change.table === 'memberships') {
    return rows.some((row) => row?.uid === viewer.user?.id);
  }
  if (change.table === 'follows') {
    return rows.some((row) => row?.wid === wid && row.uid === viewer.user?.id);
  }
  if (change.table === 'workspaces') {
    const { previous, current } = change;
    return rows.some((row) => row?.id === wid) && (previous?.visibility !== current?.visibility || previous?.oid !== current?.oid);
  }
  return false;
}

/** Access to one workspace, as a scope of the workspace itself or of rows belonging to it. */
export const workspaceAccessScope = {
  params: z.object({ wid: zId }),
  async authorize({ db, user, platform }: LiveViewer, { wid }: { wid: string }): Promise<WorkspaceRole | null> {
    return (await getWorkspaceAccess(db, wid, user, platform.config.visitors))?.role ?? null;
  },
  partition: ({ wid }: { wid: string }) => wid,
  revalidate: {
    tables: ['memberships', 'follows', 'workspaces'],
    when: (change: LiveChange, { wid }: { wid: string }, viewer: LiveViewer) => affectsWorkspaceAccess(change, wid, viewer),
  },
};

export const workspacesLive = defineLiveEntity({
  name: 'workspaces',
  table: workspaces,
  accessColumns: ['visibility', 'oid'],
  partitionField: 'id',
  scopes: {
    /** The workspaces the viewer is a member of. */
    mine: defineLiveScope({
      params: z.object({}),
      async authorize({ db, user }) {
        if (!user) throw new ORPCError('UNAUTHORIZED');
        return listMembershipRoles(db, user.id);
      },
      where: (_, roles) => (roles.size ? inArray(workspaces.id, [...roles.keys()]) : sql`false`),
      matches: (values, _, roles) => roles.has(values.id as string),
      revalidate: {
        tables: ['memberships'],
        when: (change, _, viewer) => [change.previous, change.current].some((row) => row?.uid === viewer.user?.id),
      },
      toModel: (row: WorkspaceRow, roles, viewer) => toWorkspaceModel(viewer.platform, row, roles.get(row.id) ?? 'user'),
    }),
    /** One workspace, if the viewer may see it. */
    workspace: defineLiveScope({
      ...workspaceAccessScope,
      where: ({ wid }) => eq(workspaces.id, wid),
      matches: (values, { wid }, role) => values.id === wid && canSee(role, roleOfLevel(values.visibility as number)),
      toModel: (row: WorkspaceRow, role, viewer) => toWorkspaceModel(viewer.platform, row, role),
    }),
  },
});
