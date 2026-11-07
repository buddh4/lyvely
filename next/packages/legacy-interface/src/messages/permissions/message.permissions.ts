import { ProfileRelationRole } from '../../profiles';
import { MESSAGES_MODULE_ID } from '../messages.constants';
import { createContentPermissions } from '../../content';

const Permissions = createContentPermissions(
  'Message',
  MESSAGES_MODULE_ID,
  undefined,
  {
    create: {
      default: ProfileRelationRole.Guest,
    },
  }
);

export const useMessagePermissions = () => Permissions;

export const MessagePermissions = [
  Permissions.Create,
  Permissions.Manage,
  Permissions.Write,
  Permissions.Delete,
];
