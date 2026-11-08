import { once } from 'lodash-es';
import { IAppConfigClient } from './app-config.endpoint';
import { IAppConfig } from './app-config.interface';
import { v2 } from '../bridge/v2.bridge';
import { VisitorMode } from '../permissions';

export class AppConfigClient implements IAppConfigClient {
  async getConfig(): Promise<IAppConfig> {
    const { appName, docUrl, registrationMode, visitors } = await v2().core.app.config();
    // Features and permissions are decided by the server.
    return {
      appName,
      docUrl,
      modules: {
        permissions: {
          visitorStrategy: visitors.enabled
            ? { mode: VisitorMode.Enabled, handles: visitors.handles ?? [] }
            : { mode: VisitorMode.Disabled },
        },
        features: {},
        'user-registration': { registrationMode },
      },
    };
  }
}

export const useAppConfigClient = once(() => new AppConfigClient());
