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

export const ProfileMembersManagePermission = definePermission({
  id: 'profiles.members.manage',
  moduleId: CORE_MODULE_ID,
  default: 'admin',
  min: 'owner',
  max: 'moderator',
});

/** Change the profile's permission and feature settings. */
export const ProfileSettingsManagePermission = definePermission({
  id: 'profiles.settings.manage',
  moduleId: CORE_MODULE_ID,
  default: 'admin',
  min: 'owner',
  max: 'admin',
});

export const CorePermissions = [ContentManagePermission, ProfileMembersManagePermission, ProfileSettingsManagePermission];
