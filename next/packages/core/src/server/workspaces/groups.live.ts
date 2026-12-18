import { defineWorkspaceLiveEntity } from './workspaces.live';
import { memberGroupMembers, memberGroups } from './workspaces.tables';

export const memberGroupsLive = defineWorkspaceLiveEntity({
  table: memberGroups,
  minRole: 'guest',
  toModel: ['id', 'wid', 'name', 'description'],
});

export const memberGroupMembersLive = defineWorkspaceLiveEntity({
  table: memberGroupMembers,
  minRole: 'guest',
  toModel: ['id', 'wid', 'groupId', 'uid'],
});
