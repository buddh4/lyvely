import type { ContentModel, ContentPermission } from '@lyvely/core/shared';
import { ContentWritePermission, contentRole, hasPermissionRole } from '@lyvely/core/shared';
import { MAX_CONTENT_TITLE_LENGTH } from '@lyvely/legacy-interface';
import { truncate } from 'lodash-es';
import { useAuthStore } from '@/auth';
import { useWorkspaceStore } from '@/workspaces';

/** The title of the content, or the start of its text for content without one. */
export function getContentTitle({ content }: ContentModel) {
  return content.title || truncate(content.text ?? '', { length: MAX_CONTENT_TITLE_LENGTH });
}

/**
 * Whether the viewer has a content permission on `content`, by the roles the server sent with the active workspace.
 * The server decides on every request, so a project that overrides a content policy may see actions it rejects.
 */
export function hasContentPermission(content: ContentModel, permission: ContentPermission) {
  const { workspace } = useWorkspaceStore();
  const required = workspace?.contentPermissions[permission.id];
  if (!workspace || workspace.archived || !required) return false;
  const isAuthor = content.meta.createdBy === useAuthStore().user?.id;
  return hasPermissionRole('content', contentRole(workspace.role, isAuthor), required);
}

/** Whether to offer editing, by the default `ContentWritePolicy`. */
export function canWriteContent(content: ContentModel) {
  return hasContentPermission(content, ContentWritePermission);
}
