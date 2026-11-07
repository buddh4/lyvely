import { ProfileType, ProfileVisibilityLevel } from '@lyvely/legacy-interface';
import { ISelectOptions } from '@lyvely/ui';
import { useWorkspaceStore } from '../stores';
import { useAuthStore } from '../../auth';

export interface IWorkspaceVisibilityOptions {
  type?: ProfileType;
  hasOrg: boolean;
}

/**
 * Returns workspace visibility options
 * @param options
 */
export function getWorkspaceVisibilityOptions(options?: IWorkspaceVisibilityOptions): ISelectOptions {
  const workspace = useWorkspaceStore().workspace;

  const type = options?.type || workspace?.type;
  const hasOrg = options?.hasOrg || workspace?.hasOrg;

  const memberVisibilityLabel =
    type === ProfileType.User ? 'workspaces.visibility.me' : 'workspaces.visibility.member';

  const visibilityOptions: ISelectOptions = [
    { label: memberVisibilityLabel, value: ProfileVisibilityLevel.Member },
    { label: 'workspaces.visibility.user', value: ProfileVisibilityLevel.User },
  ];

  if (hasOrg) {
    visibilityOptions.push({
      label: 'workspaces.visibility.organization',
      value: ProfileVisibilityLevel.Organization,
    });
  }

  const visitorsAllowed = useAuthStore().isVisitorModeEnabled();

  if (visitorsAllowed) {
    visibilityOptions.push({
      label: 'workspaces.visibility.visitor',
      value: ProfileVisibilityLevel.Visitor,
    });
  }

  return visibilityOptions;
}
