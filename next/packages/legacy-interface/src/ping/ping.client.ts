import { useSingleton } from '@lyvely-next/legacy-common';
import { v2 } from '../bridge/v2.bridge';

class PingClient {
  async ping(): Promise<boolean> {
    try {
      await v2().core.app.config();
      return true;
    } catch (e) {
      return false;
    }
  }
}

export const usePingClient = useSingleton(() => new PingClient());
