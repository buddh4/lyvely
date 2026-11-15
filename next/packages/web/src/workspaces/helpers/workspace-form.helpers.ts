import { ISelectOptions } from '@lyvely/ui';
import { useWorkspaceStore } from '../stores';
import { useAuthStore } from '../../auth';

/** Who may see the active workspace, or one of the given type. Visitors only if the platform allows them. */
export function getWorkspaceVisibilityOptions(type = useWorkspaceStore().workspace?.type): ISelectOptions {
  const visibilityOptions: ISelectOptions = [
    { label: type === 'user' ? 'workspaces.visibility.me' : 'workspaces.visibility.member', value: 'member' },
    { label: 'workspaces.visibility.user', value: 'user' },
  ];

  if (useAuthStore().isVisitorModeEnabled()) {
    visibilityOptions.push({ label: 'workspaces.visibility.visitor', value: 'visitor' });
  }

  return visibilityOptions;
}
