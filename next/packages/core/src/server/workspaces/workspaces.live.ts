import { ORPCError } from '@orpc/server';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { canSee, roleOfLevel, zId, type MembershipRole, type WorkspaceRole } from '@/shared';
import type { LiveChange, LiveEntityOf, LiveScopeOf, LiveViewer } from '../live/live-entity';
import { getWorkspaceAccess, listMembershipRoles, toWorkspaceModel } from './workspaces.service';
import { workspaces, type WorkspaceRow } from './workspaces.tables';

/** Whether a change may alter the viewer's access to a workspace: their membership or its visibility. */
export function affectsWorkspaceAccess(change: LiveChange, wid: string, viewer: LiveViewer): boolean {
  const rows = [change.previous, change.current];
  if (change.table === 'memberships') {
    return rows.some((row) => row?.wid === wid && row.uid === viewer.user?.id);
  }
  if (change.table === 'workspaces') {
    return rows.some((row) => row?.id === wid) && change.previous?.visibility !== change.current?.visibility;
  }
  return false;
}

/** Access to one workspace, as a scope of the workspace itself or of rows belonging to it. */
export const workspaceAccessScope = {
  params: z.object({ wid: zId }),
  async authorize({ db, user }: LiveViewer, { wid }: { wid: string }): Promise<WorkspaceRole | null> {
    return (await getWorkspaceAccess(db, wid, user))?.role ?? null;
  },
  partition: ({ wid }: { wid: string }) => wid,
  revalidate: {
    tables: ['memberships', 'workspaces'],
    when: (change: LiveChange, { wid }: { wid: string }, viewer: LiveViewer) => affectsWorkspaceAccess(change, wid, viewer),
  },
};

export const workspacesLive = {
  name: 'workspaces',
  table: workspaces,
  accessColumns: ['visibility'],
  partitionField: 'id',
  scopes: {
    /** The workspaces the viewer is a member of. */
    mine: {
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
      toModel: (row, roles, viewer) => toWorkspaceModel(viewer.platform, row, roles.get(row.id) ?? 'user'),
    } satisfies LiveScopeOf<'workspaces', 'mine', WorkspaceRow, Map<string, MembershipRole>>,
    /** One workspace, if the viewer may see it. */
    workspace: {
      ...workspaceAccessScope,
      where: ({ wid }) => eq(workspaces.id, wid),
      matches: (values, { wid }, role) => values.id === wid && canSee(role, roleOfLevel(values.visibility as number)),
      toModel: (row, role, viewer) => toWorkspaceModel(viewer.platform, row, role),
    } satisfies LiveScopeOf<'workspaces', 'workspace', WorkspaceRow, WorkspaceRole>,
  },
} satisfies LiveEntityOf<'workspaces', WorkspaceRow>;
