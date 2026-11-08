import { defineGlobalPermission } from './global-permissions';
import { definePermission } from './permissions';

export const CORE_MODULE_ID = 'core';

/** Edit and delete other users' content. Authors can always edit their own content while they are members. */
export const ContentManagePermission = definePermission({
  id: 'content.manage',
  moduleId: CORE_MODULE_ID,
  default: 'moderator',
  min: 'admin',
  max: 'member',
});

export const WorkspaceMembersManagePermission = definePermission({
  id: 'workspaces.members.manage',
  moduleId: CORE_MODULE_ID,
  default: 'admin',
  min: 'owner',
  max: 'moderator',
});

/** Change the workspace's permission and feature settings. */
export const WorkspaceSettingsManagePermission = definePermission({
  id: 'workspaces.settings.manage',
  moduleId: CORE_MODULE_ID,
  default: 'admin',
  min: 'owner',
  max: 'admin',
});

/** Create, rename and archive the tags of a workspace, and add new tags while tagging content. */
export const TagsManagePermission = definePermission({
  id: 'tags.manage',
  moduleId: CORE_MODULE_ID,
  default: 'moderator',
  min: 'admin',
  max: 'member',
});

/** Create group workspaces. Private workspaces are created on registration. */
export const CreateGroupWorkspacePermission = defineGlobalPermission({
  id: 'workspaces.create-group',
  moduleId: CORE_MODULE_ID,
  default: 'user',
});

export const CoreGlobalPermissions = [CreateGroupWorkspacePermission];

export const CorePermissions = [
  ContentManagePermission,
  WorkspaceMembersManagePermission,
  WorkspaceSettingsManagePermission,
  TagsManagePermission,
];
