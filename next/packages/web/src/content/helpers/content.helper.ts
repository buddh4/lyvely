import type { ContentModel, ContentPermission } from '@lyvely/core/shared';
import { ContentWritePermission, contentRole, hasPermissionRole, isGrantedToGroups } from '@lyvely/core/shared';
import { MAX_CONTENT_TITLE_LENGTH } from '@lyvely/legacy-interface';
import { truncate } from 'lodash-es';
import { useAuthStore } from '@/auth';
import { useWorkspaceStore } from '@/workspaces';

/** The title of the content, or the start of its text for content without one. */
export function getContentTitle({ content }: ContentModel) {
  return content.title || truncate(content.text ?? '', { length: MAX_CONTENT_TITLE_LENGTH });
}

/**
 * Whether the viewer has a content permission on `content`, by the roles the server sent with the active workspace and
 * the content's own overrides. The server decides on every request, so a project that overrides a content policy may see actions it rejects.
 */
export function hasContentPermission(content: ContentModel, permission: ContentPermission) {
  const { workspace } = useWorkspaceStore();
  const required = workspace?.contentPermissions[permission.id];
  if (!workspace || workspace.archived || !required) return false;
  const uid = useAuthStore().user?.id ?? '';
  const relations = {
    manager: content.meta.managerIds.includes(uid),
    author: content.meta.createdBy === uid,
    assignee: content.meta.assigneeIds.includes(uid),
  };
  const role = content.meta.permissions[permission.id] ?? required;
  const roleOnContent = contentRole(workspace.role, relations);
  if (hasPermissionRole('content', roleOnContent, role)) return true;
  // Groups set on the content replace those of the workspace.
  const groups = content.meta.permissionGroups[permission.id] ?? workspace.contentPermissionGroups[permission.id];
  return isGrantedToGroups(permission, roleOnContent, groups, workspace.groupIds);
}

/** Whether to offer editing, by the default `ContentWritePolicy`. */
export function canWriteContent(content: ContentModel) {
  return hasContentPermission(content, ContentWritePermission);
}
