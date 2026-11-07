import type { ContentModel } from '@lyvely/core/shared';
import { ContentManagePermission } from '@lyvely/core/shared';
import { getGrantedPermissions, MAX_CONTENT_TITLE_LENGTH } from '@lyvely/legacy-interface';
import { truncate } from 'lodash-es';
import { useAuthStore } from '../../auth/stores/auth.store';
import { useProfileStore } from '../../profiles/stores/profile.store';

/** The title of the content, or the start of its text for content without one. */
export function getContentTitle({ content }: ContentModel) {
  return content.title || truncate(content.text ?? '', { length: MAX_CONTENT_TITLE_LENGTH });
}

/**
 * Whether to offer editing, by the default `ContentWritePolicy`. The server decides on every request, so a project
 * that overrides the policy may see this offered for content it rejects.
 */
export function canWriteContent(content: ContentModel) {
  const profileStore = useProfileStore();
  const { profile } = profileStore;
  if (!profile) return false;
  if (getGrantedPermissions(profile)?.includes(ContentManagePermission.id)) return true;
  return content.meta.createdBy === useAuthStore().user?.id && profileStore.isMember();
}
