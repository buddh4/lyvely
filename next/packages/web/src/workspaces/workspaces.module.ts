import { registerAfterNavigationHooks, registerGuards, router } from '../lyvely.router';
import { workspaceRoutes } from './routes';
import { loadWorkspaceGuard, setWorkspacePageTitleGuard, watchWorkspaceAccess } from './guards';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { registerComponentStackEntries, registerLayouts, registerMenuEntries } from '@lyvely/ui';
import {
  LAYOUT_WORKSPACE,
  LAYOUT_WORKSPACE_FULL,
  LAYOUT_WORKSPACE_SETTINGS,
  LAYOUT_WORKSPACE_XL,
  MENU_WORKSPACE_DRAWER,
  MENU_WORKSPACE_SETTINGS,
  STACK_WORKSPACE_LAYOUT,
  STACK_WORKSPACE_TOP_RIGHT_NAVIGATION,
} from './workspace.constants';
// Legacy clients not ported yet resolve the active workspace and its id header through these.
import { setCurrentProfileIdProvider, useApiRequestInterceptor } from '@lyvely/legacy-interface';
import { useWorkspaceStore } from './stores';
import { IModule } from '../core';
import { workspaceIdInterceptor } from './interceptors';

const WORKSPACES_MODULE_ID = 'workspaces';

export const workspacesModule = () => {
  return {
    id: WORKSPACES_MODULE_ID,
    i18n: {
      base: (locale: string) => import(`./locales/base.${locale}.json`),
      i18n: (locale: string) => import(`./locales/i18n.${locale}.json`),
      settings: (locale: string) => import(`./locales/settings.${locale}.json`),
    },
    routes: workspaceRoutes,
    init: () => {
      useApiRequestInterceptor(workspaceIdInterceptor);
      setCurrentProfileIdProvider(() => useWorkspaceStore().workspace?.id);
      registerGuards([loadWorkspaceGuard]);
      // Pinia is active once the first navigation is done.
      void router.isReady().then(() => watchWorkspaceAccess(router));
      registerAfterNavigationHooks([setWorkspacePageTitleGuard]);
      registerLayouts([
        {
          id: LAYOUT_WORKSPACE,
          component: () => import('./layouts/WorkspaceLayout.vue'),
          props: {},
        },
        {
          id: LAYOUT_WORKSPACE_XL,
          component: () => import('./layouts/WorkspaceLayout.vue'),
          props: { containerWidth: 'xl' },
        },
        {
          id: LAYOUT_WORKSPACE_FULL,
          component: () => import('./layouts/WorkspaceLayout.vue'),
          props: { containerWidth: 'full' },
        },
        {
          id: LAYOUT_WORKSPACE_SETTINGS,
          component: () => import('./layouts/WorkspaceSettingsLayout.vue'),
        },
      ]);
      registerComponentStackEntries(STACK_WORKSPACE_LAYOUT, [
        {
          id: 'CreateWorkspaceModal',
          component: () => import('./components/modals/CreateWorkspaceModal.vue'),
        },
      ]);
      registerComponentStackEntries(STACK_WORKSPACE_TOP_RIGHT_NAVIGATION, [
        {
          id: 'follow-workspace',
          component: () => import('./components/FollowButton.vue'),
          sortOrder: 100,
        },
      ]);
      registerMenuEntries(MENU_WORKSPACE_DRAWER, [
        () => ({
          id: 'workspaceUsers',
          moduleId: WORKSPACES_MODULE_ID,
          to: { name: 'WorkspaceUsers' },
          icon: 'users',
          sortOrder: 3000,
          text: 'workspaces.users.label',
          condition: useWorkspaceStore().isMultiUserWorkspace,
        }),
        () => ({
          id: 'organizationWorkspaces',
          moduleId: WORKSPACES_MODULE_ID,
          to: { name: 'OrganizationWorkspaces' },
          icon: 'users',
          sortOrder: 3100,
          text: 'workspaces.organization.label',
          condition: useWorkspaceStore().workspace?.type === 'organization',
        }),
        () => ({
          id: 'workspaceSettings',
          moduleId: WORKSPACES_MODULE_ID,
          to: { name: 'WorkspaceSettings' },
          condition: useWorkspaceStore().isMember(),
          icon: 'settings',
          sortOrder: 4000,
          text: 'workspaces.settings.label',
        }),
      ]);

      registerMenuEntries(MENU_WORKSPACE_SETTINGS, [
        () => ({
          id: 'workspaceMembership',
          moduleId: WORKSPACES_MODULE_ID,
          text: 'workspaces.settings.membership.label',
          condition: useWorkspaceStore().isMember(),
          sortOrder: 1000,
          to: { name: 'WorkspaceMembershipSettings' },
        }),
        () => ({
          id: 'generalWorkspaceSettings',
          moduleId: WORKSPACES_MODULE_ID,
          text: 'workspaces.settings.general.label',
          condition: useWorkspaceStore().hasPermission(WorkspaceSettingsManagePermission),
          sortOrder: 2000,
          to: { name: 'GeneralWorkspaceSettings' },
        }),
        () => ({
          id: 'workspacePermissions',
          moduleId: WORKSPACES_MODULE_ID,
          text: 'workspaces.settings.permissions.label',
          condition: useWorkspaceStore().hasPermission(WorkspaceSettingsManagePermission),
          sortOrder: 3000,
          to: { name: 'WorkspacePermissionsSettings' },
        }),
        () => ({
          id: 'workspaceFeatureSettings',
          moduleId: WORKSPACES_MODULE_ID,
          text: 'workspaces.settings.features.label',
          condition: useWorkspaceStore().hasPermission(WorkspaceSettingsManagePermission),
          sortOrder: 4000,
          to: { name: 'WorkspaceFeaturesSettings' },
        }),
        () => ({
          id: 'workspacePreferences',
          moduleId: WORKSPACES_MODULE_ID,
          text: 'workspaces.settings.preferences.label',
          condition: useWorkspaceStore().hasPermission(WorkspaceSettingsManagePermission),
          sortOrder: 5000,
          to: { name: 'WorkspacePreferences' },
        }),
      ]);
    },
  } as IModule;
};
