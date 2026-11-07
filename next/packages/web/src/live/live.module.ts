import { useLiveStore } from './stores/live.store';
import { useLiveSyncStore } from './stores/live-sync.store';
import { type IModule, useEventBus } from '../core';

export const useLiveModule = () => {
  return {
    id: 'live',
    init: () => {
      useEventBus().on('app.mount.post', () => {
        useLiveStore().init();
        useLiveSyncStore().start();
      });
    },
  } satisfies IModule;
};
