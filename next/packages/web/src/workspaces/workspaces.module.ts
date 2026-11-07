import { registerAfterNavigationHooks, registerGuards } from '../lyvely.router';
import { workspaceRoutes } from './routes';
import { loadWorkspaceGuard, setWorkspacePageTitleGuard } from './guards';
import { registerComponentStackEntries, registerLayouts, registerMenuEntries } from '@lyvely/ui';
import {
  LAYOUT_WORKSPACE,
  LAYOUT_WORKSPACE_FULL,
  LAYOUT_WORKSPACE_SETTINGS,
  LAYOUT_WORKSPACE_XL,
  MENU_WORKSPACE_DRAWER,
  MENU_WORKSPACE_SETTINGS,
  STACK_WORKSPACE_LAYOUT,
} from './workspace.constants';
import {
  ProfileRelationRole,
  PROFILES_MODULE_ID,
  setCurrentProfileIdProvider,
  useApiRequestInterceptor,
} from '@lyvely/legacy-interface';
import { useWorkspaceStore } from './stores';
import { IModule } from '../core';
import { workspaceIdInterceptor } from './interceptors';

export const workspacesModule = () => {
  return {
    id: PROFILES_MODULE_ID,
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
      registerMenuEntries(MENU_WORKSPACE_DRAWER, [
        () => ({
          id: 'workspaceUsers',
          moduleId: PROFILES_MODULE_ID,
          to: { name: 'WorkspaceUsers' },
          icon: 'users',
          sortOrder: 3000,
          text: 'workspaces.users.label',
          condition: useWorkspaceStore().isMultiUserProfile,
        }),
        () => ({
          id: 'workspaceSettings',
          moduleId: PROFILES_MODULE_ID,
          to: { name: 'WorkspaceSettings' },
          condition: useWorkspaceStore().isMember(),
          icon: 'settings',
          sortOrder: 4000,
          text: 'workspaces.settings.label',
        }),
      ]);

      // TODO: Permissions
      registerMenuEntries(MENU_WORKSPACE_SETTINGS, [
        () => ({
          id: 'workspaceMembership',
          moduleId: PROFILES_MODULE_ID,
          text: 'workspaces.settings.membership.label',
          condition: useWorkspaceStore().isMember(),
          sortOrder: 1000,
          to: { name: 'WorkspaceMembershipSettings' },
        }),
        () => ({
          id: 'generalWorkspaceSettings',
          moduleId: PROFILES_MODULE_ID,
          text: 'workspaces.settings.general.label',
          condition: useWorkspaceStore().verifyRoleLevel(ProfileRelationRole.Admin),
          sortOrder: 2000,
          to: { name: 'GeneralWorkspaceSettings' },
        }),
        () => ({
          id: 'workspacePermissions',
          moduleId: PROFILES_MODULE_ID,
          text: 'workspaces.settings.permissions.label',
          condition: useWorkspaceStore().verifyRoleLevel(ProfileRelationRole.Admin),
          sortOrder: 3000,
          to: { name: 'WorkspacePermissionsSettings' },
        }),
        () => ({
          id: 'workspaceFeatureSettings',
          moduleId: PROFILES_MODULE_ID,
          text: 'workspaces.settings.features.label',
          condition: useWorkspaceStore().verifyRoleLevel(ProfileRelationRole.Admin),
          sortOrder: 4000,
          to: { name: 'WorkspaceFeaturesSettings' },
        }),
        () => ({
          id: 'workspacePreferences',
          moduleId: PROFILES_MODULE_ID,
          text: 'workspaces.settings.preferences.label',
          condition: useWorkspaceStore().verifyRoleLevel(ProfileRelationRole.Admin),
          sortOrder: 5000,
          to: { name: 'WorkspacePreferences' },
        }),
      ]);
    },
  } as IModule;
};
