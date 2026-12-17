import { definePermission } from './permissions';

export const CORE_MODULE_ID = 'core';

/** Edit content. By default moderators and authors, who rank above moderators on their own content. */
export const ContentWritePermission = definePermission({
  id: 'content.write',
  moduleId: CORE_MODULE_ID,
  type: 'content',
  default: 'moderator',
  min: 'manager',
  max: 'member',
});

/** Delete content, with the same defaults as `ContentWritePermission`. */
export const ContentDeletePermission = definePermission({
  id: 'content.delete',
  moduleId: CORE_MODULE_ID,
  type: 'content',
  default: 'moderator',
  min: 'manager',
  max: 'member',
});

export const WorkspaceMembersManagePermission = definePermission({
  id: 'workspaces.members.manage',
  moduleId: CORE_MODULE_ID,
  type: 'workspace',
  default: 'admin',
  min: 'owner',
  max: 'moderator',
});

/** Change the workspace's permission and feature settings. */
export const WorkspaceSettingsManagePermission = definePermission({
  id: 'workspaces.settings.manage',
  moduleId: CORE_MODULE_ID,
  type: 'workspace',
  default: 'admin',
  min: 'owner',
  max: 'admin',
});

/** Create, rename and archive the tags of a workspace, and add new tags while tagging content. */
export const TagsManagePermission = definePermission({
  id: 'tags.manage',
  moduleId: CORE_MODULE_ID,
  type: 'workspace',
  default: 'moderator',
  min: 'admin',
  max: 'member',
});

/** Create group workspaces. Private workspaces are created on registration. */
export const CreateGroupWorkspacePermission = definePermission({
  id: 'workspaces.create-group',
  moduleId: CORE_MODULE_ID,
  type: 'global',
  default: 'user',
});

/** List users, change their global role and disable their accounts. */
export const UsersManagePermission = definePermission({
  id: 'users.manage',
  moduleId: CORE_MODULE_ID,
  type: 'global',
  default: 'admin',
  min: 'admin',
  max: 'moderator',
});

export const CorePermissions = [
  ContentWritePermission,
  ContentDeletePermission,
  WorkspaceMembersManagePermission,
  WorkspaceSettingsManagePermission,
  TagsManagePermission,
  CreateGroupWorkspacePermission,
  UsersManagePermission,
];
