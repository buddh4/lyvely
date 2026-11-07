import { useWorkspaceStore } from '../stores';
import { InternalAxiosRequestConfig } from 'axios';

export const workspaceIdInterceptor = function (config: InternalAxiosRequestConfig) {
  const { workspace } = useWorkspaceStore();
  if (workspace) {
    if (config.url?.startsWith('workspaces/:pid')) {
      config.url = config.url.replace('workspaces/:pid', `workspaces/${workspace.id}`);
    }

    if (config.url?.startsWith('workspaces/:handle')) {
      config.url = config.url.replace('workspaces/:handle', `workspaces/${workspace.handle}`);
    }

    // We add the oid for organization sub workspaces for server side optimization
    if (workspace.hasOrg) {
      config.params.oid = workspace.oid;
    }
  }
  return config;
};
