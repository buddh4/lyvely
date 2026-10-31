import { IProfilePermission, ProfileRelationRole } from '../interfaces';
import { PROFILES_MODULE_ID } from '../profiles.constants';
import { BasePermissionType } from '../../permissions';

export const ManageTagsPermission: IProfilePermission = {
  id: 'tags.permissions.manage',
  moduleId: PROFILES_MODULE_ID,
  name: 'tags.permissions.manage.name',
  description: 'tags.permissions.manage.description',
  type: BasePermissionType.Profile,
  min: ProfileRelationRole.Admin,
  max: ProfileRelationRole.Guest,
  default: ProfileRelationRole.Member,
};

export const useTagPermissions = () => ({
  Manage: ManageTagsPermission,
});

export const TagPermissions = [ManageTagsPermission];
