import { ifIsMultiUserWorkspace, toWorkspaceHome } from '../guards';
import { translation } from '../../i18n';
import { workspacePath, workspaceRoot } from './workspace-route.helper';
import { RouteRecordRaw } from 'vue-router';
import { WorkspaceSettingsManagePermission } from '@lyvely/core/shared';
import { LAYOUT_WORKSPACE, LAYOUT_WORKSPACE_SETTINGS } from '../workspace.constants';

export const workspaceRoutes = [
  {
    path: '/pid/:pid/:view?',
    name: 'PID',
  },
  {
    path: workspaceRoot(),
    name: 'WorkspaceRoot',
    beforeEnter: [toWorkspaceHome],
  },
  {
    path: workspacePath(),
    name: 'WorkspaceHome',
    beforeEnter: [toWorkspaceHome],
  },
  {
    path: workspacePath('/users'),
    name: 'WorkspaceUsers',
    meta: {
      layout: LAYOUT_WORKSPACE,
    },
    component: () => import('../views/WorkspaceUsers.vue'),
    beforeEnter: [ifIsMultiUserWorkspace],
  },
  {
    path: workspacePath('/workspaces'),
    name: 'OrganizationWorkspaces',
    meta: {
      layout: LAYOUT_WORKSPACE,
      title: translation('workspaces.organization.title'),
    },
    component: () => import('../views/OrganizationWorkspaces.vue'),
  },
  {
    path: workspacePath('/settings'),
    name: 'WorkspaceSettings',
    meta: {
      layout: LAYOUT_WORKSPACE_SETTINGS,
      i18n: {
        load: [{ module: 'workspaces', section: 'settings' }],
      },
    },
    redirect: { name: 'WorkspaceMembershipSettings' },
    children: [
      {
        name: 'WorkspaceMembershipSettings',
        path: workspacePath('membership'),
        meta: {
          title: translation('workspaces.settings.membership.title'),
          role: 'member' as const,
        },
        component: () => import('../views/WorkspaceMembershipSettings.vue'),
      },
      {
        path: workspacePath('/settings/features'),
        name: 'WorkspaceFeaturesSettings',
        meta: {
          title: translation('workspace.settings.features.title'),
          permission: WorkspaceSettingsManagePermission.id,
        },
        component: () => import('../views/WorkspaceFeaturesSettings.vue'),
      },
      {
        path: workspacePath('/settings/permissions'),
        name: 'WorkspacePermissionsSettings',
        meta: {
          title: translation('workspaces.settings.permissions.title'),
          permission: WorkspaceSettingsManagePermission.id,
        },
        component: () => import('../views/WorkspacePermissionSettings.vue'),
      },
      {
        name: 'GeneralWorkspaceSettings',
        path: workspacePath('general'),
        meta: {
          title: translation('workspaces.settings.general.title'),
          permission: WorkspaceSettingsManagePermission.id,
        },
        component: () => import('../views/GeneralWorkspaceSettings.vue'),
      },
      {
        name: 'WorkspacePreferences',
        path: workspacePath('preferences'),
        meta: {
          title: translation('workspaces.settings.preferences.title'),
          permission: WorkspaceSettingsManagePermission.id,
          i18n: {
            load: [
              { module: 'workspaces', section: 'settings' },
              { module: 'workspaces', section: 'i18n' },
            ],
          },
        },
        component: () => import('../views/WorkspacePreferences.vue'),
      },
    ],
  },
] as Array<RouteRecordRaw>;
