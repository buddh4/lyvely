import { definePermission } from './permissions';

export const CORE_MODULE_ID = 'core';

/** Edit content. By default moderators and authors, who rank above moderators on their own content. */
export const ContentWritePermission = definePermission({
  id: 'content.write',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.content_write.name',
  description: 'workspaces.permissions.content_write.description',
  type: 'content',
  default: 'moderator',
  min: 'manager',
  max: 'member',
});

/** Delete content, with the same defaults as `ContentWritePermission`. */
export const ContentDeletePermission = definePermission({
  id: 'content.delete',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.content_delete.name',
  description: 'workspaces.permissions.content_delete.description',
  type: 'content',
  default: 'moderator',
  min: 'manager',
  max: 'member',
});

/** Make members managers or assignees of content. */
export const ContentAssignPermission = definePermission({
  id: 'content.assign',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.content_assign.name',
  description: 'workspaces.permissions.content_assign.description',
  type: 'content',
  default: 'moderator',
  min: 'manager',
  max: 'member',
});

/** Change the permissions of one content, which override the workspace settings for it. */
export const ContentManagePermission = definePermission({
  id: 'content.manage',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.content_manage.name',
  description: 'workspaces.permissions.content_manage.description',
  type: 'content',
  default: 'manager',
  min: 'admin',
  max: 'member',
});

export const WorkspaceMembersManagePermission = definePermission({
  id: 'workspaces.members.manage',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.members_manage.name',
  description: 'workspaces.permissions.members_manage.description',
  type: 'workspace',
  default: 'admin',
  min: 'owner',
  max: 'moderator',
});

/** Change the workspace's permission and feature settings. */
export const WorkspaceSettingsManagePermission = definePermission({
  id: 'workspaces.settings.manage',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.settings_manage.name',
  description: 'workspaces.permissions.settings_manage.description',
  type: 'workspace',
  default: 'admin',
  min: 'owner',
  max: 'admin',
});

/** Create, rename and archive the tags of a workspace, and add new tags while tagging content. */
export const TagsManagePermission = definePermission({
  id: 'tags.manage',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.tags_manage.name',
  description: 'workspaces.permissions.tags_manage.description',
  type: 'workspace',
  default: 'moderator',
  min: 'admin',
  max: 'member',
});

/** Create group workspaces. Private workspaces are created on registration. */
export const CreateGroupWorkspacePermission = definePermission({
  id: 'workspaces.create-group',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.create_group.name',
  description: 'workspaces.permissions.create_group.description',
  type: 'global',
  default: 'user',
});

/** List users, change their global role and disable their accounts. */
export const UsersManagePermission = definePermission({
  id: 'users.manage',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.users_manage.name',
  description: 'workspaces.permissions.users_manage.description',
  type: 'global',
  default: 'admin',
  min: 'admin',
  max: 'moderator',
});

/** Create organizations, which other workspaces can belong to. */
export const CreateOrganizationPermission = definePermission({
  id: 'workspaces.create-organization',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.create_organization.name',
  description: 'workspaces.permissions.create_organization.description',
  type: 'global',
  default: 'moderator',
  min: 'admin',
  max: 'user',
});

/**
 * In an organization: create workspaces that belong to it. A workspace's organization is chosen when it is created
 * and never changes.
 */
export const OrganizationCreateWorkspacePermission = definePermission({
  id: 'organizations.create-workspace',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.organization_create_workspace.name',
  description: 'workspaces.permissions.organization_create_workspace.description',
  type: 'workspace',
  default: 'member',
  min: 'admin',
  max: 'member',
});

/** Follow a workspace, which gives the role `follower` in it. */
export const FollowWorkspacePermission = definePermission({
  id: 'workspaces.follow',
  moduleId: CORE_MODULE_ID,
  name: 'workspaces.permissions.follow.name',
  description: 'workspaces.permissions.follow.description',
  type: 'workspace',
  default: 'user',
  min: 'admin',
  max: 'user',
});

export const CorePermissions = [
  ContentWritePermission,
  ContentDeletePermission,
  ContentAssignPermission,
  ContentManagePermission,
  WorkspaceMembersManagePermission,
  WorkspaceSettingsManagePermission,
  TagsManagePermission,
  CreateGroupWorkspacePermission,
  UsersManagePermission,
  CreateOrganizationPermission,
  OrganizationCreateWorkspacePermission,
  FollowWorkspacePermission,
];
