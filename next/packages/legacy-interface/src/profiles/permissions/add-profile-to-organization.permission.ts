import { BasePermissionType, PERMISSIONS_MODULE_ID } from '../../permissions';
import type { IProfilePermission } from '../interfaces';
import { ProfileRelationRole, ProfileType } from '../interfaces';

export const AddProfileToOrganizationPermission: IProfilePermission = {
  id: 'add-profile-to-organization',
  moduleId: PERMISSIONS_MODULE_ID,
  name: 'workspaces.permissions.add-profile-to-organization.name',
  description: 'workspaces.permissions.add-profile-to-organization.description',
  type: BasePermissionType.Profile,
  profileTypes: [ProfileType.Organization],
  min: ProfileRelationRole.Admin,
  max: ProfileRelationRole.User,
  default: ProfileRelationRole.User,
};
