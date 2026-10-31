import { useSingleton } from '@lyvely-next/legacy-common';
import { IAppConfigClient } from './app-config.endpoint';
import { IAppConfig } from './app-config.interface';
import { v2 } from '../bridge/v2.bridge';
import { VisitorMode } from '../permissions';

export class AppConfigClient implements IAppConfigClient {
  async getConfig(): Promise<IAppConfig> {
    const { appName, docUrl, registrationMode } = await v2().core.app.config();
    // Visitor access is not ported yet; features and permissions are decided by the server.
    return {
      appName,
      docUrl,
      modules: {
        permissions: { visitorStrategy: { mode: VisitorMode.Disabled } },
        features: {},
        'user-registration': { registrationMode },
      },
    };
  }
}

export const useAppConfigClient = useSingleton(() => new AppConfigClient());
