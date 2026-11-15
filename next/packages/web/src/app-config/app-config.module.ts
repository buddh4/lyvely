import { IModule } from '../core';
import { appConfigGuard } from './app-config.guard';
import { registerGuards } from '../lyvely.router';

export const appConfigModule = () => {
  return {
    id: 'app-config',
    init: () => {
      registerGuards([{ guard: appConfigGuard, sortOrder: 1000 }]);
    },
  } as IModule;
};
