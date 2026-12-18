import { eq } from 'drizzle-orm';
import { hasRole, type WorkspaceRole } from '@/shared';
import { defineLiveEntity, defineLiveScope, type LiveViewer } from '../live/live-entity';
import { workspaceAccessScope } from './workspaces.live';
import { memberGroupMembers, memberGroups } from './workspaces.tables';

/** The groups of a workspace are visible to its guests and above, like `groups.list`. */
const groupsScope = {
  ...workspaceAccessScope,
  async authorize(viewer: LiveViewer, params: { wid: string }): Promise<WorkspaceRole | null> {
    const role = await workspaceAccessScope.authorize(viewer, params);
    return role && hasRole(role, 'guest') ? role : null;
  },
  matches: (values: Readonly<Record<string, unknown>>, { wid }: { wid: string }) =>
    values.wid === wid,
};

export const memberGroupsLive = defineLiveEntity({
  name: 'member_groups',
  table: memberGroups,
  accessColumns: ['wid'],
  partitionField: 'wid',
  toModel: (row) => ({ id: row.id, wid: row.wid, name: row.name, description: row.description }),
  scopes: {
    /** The groups of one workspace. */
    workspace: defineLiveScope({ ...groupsScope, where: ({ wid }) => eq(memberGroups.wid, wid) }),
  },
});

export const memberGroupMembersLive = defineLiveEntity({
  name: 'member_group_members',
  table: memberGroupMembers,
  accessColumns: ['wid'],
  partitionField: 'wid',
  toModel: (row) => ({ id: row.id, wid: row.wid, groupId: row.groupId, uid: row.uid }),
  scopes: {
    /** The group members of one workspace. */
    workspace: defineLiveScope({
      ...groupsScope,
      where: ({ wid }) => eq(memberGroupMembers.wid, wid),
    }),
  },
});
