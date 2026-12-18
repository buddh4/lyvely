import { ISelectOptions } from '@lyvely/ui';
import { useWorkspaceStore } from '../stores';
import { useAuthStore } from '../../auth';

/**
 * Who may see the active workspace, or one of the given type. Members of its organization only if it belongs to one,
 * visitors only if the platform allows them.
 */
export function getWorkspaceVisibilityOptions(
  type = useWorkspaceStore().workspace?.type
): ISelectOptions {
  const visibilityOptions: ISelectOptions = [
    {
      label: type === 'user' ? 'workspaces.visibility.me' : 'workspaces.visibility.member',
      value: 'member',
    },
  ];
  if (useWorkspaceStore().workspace?.organizationId) {
    visibilityOptions.push({ label: 'workspaces.visibility.organization', value: 'organization' });
  }
  visibilityOptions.push({ label: 'workspaces.visibility.user', value: 'user' });

  if (useAuthStore().isVisitorModeEnabled()) {
    visibilityOptions.push({ label: 'workspaces.visibility.visitor', value: 'visitor' });
  }

  return visibilityOptions;
}
