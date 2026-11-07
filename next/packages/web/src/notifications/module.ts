import { NOTIFICATIONS_MODULE_ID } from '@lyvely/legacy-interface';
import { IModule } from '../core';
import { registerComponentStackEntry } from '@lyvely/ui';
import { STACK_WORKSPACE_TOP_RIGHT_NAVIGATION } from '../workspaces';
import { useAuthStore } from '../auth';

export default () => {
  return {
    id: NOTIFICATIONS_MODULE_ID,
    init: () => {
      registerComponentStackEntry(STACK_WORKSPACE_TOP_RIGHT_NAVIGATION, {
        id: 'notification-drawer',
        component: () => import('./components/NotificationDrawer.vue'),
        condition: () => useAuthStore().isAuthenticated,
        sortOrder: 200,
      });
    },
  } as IModule;
};
