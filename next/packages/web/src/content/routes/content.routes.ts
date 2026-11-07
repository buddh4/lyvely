import { translation } from '@/i18n';
import { workspacePath } from '@/workspaces';
import { RouteRecordRaw } from 'vue-router';

export const contentRoutes = [
  {
    name: 'Stream',
    path: workspacePath('/stream'),
    component: () => import('../views/ContentStreamLayout.vue'),
    meta: {
      layout: 'workspace-full',
    },
    children: [
      {
        path: '',
        name: 'stream',
        component: () => import('../views/ContentStreamView.vue'),
        meta: {
          layout: 'workspace-full',
          title: translation('stream.title'),
          breadcrumb: [translation('stream.breadcrumb.stream')],
          showMobileFooter: false,
        },
      },
      {
        path: ':cid',
        name: 'content-details',
        component: () => import('../views/ContentDetailsView.vue'),
        meta: {
          layout: 'workspace-full',
          title: translation('stream.title'),
          baseName: 'stream',
          showMobileFooter: false,
          breadcrumb: [
            translation('stream.breadcrumb.stream'),
            translation('stream.breadcrumb.content_details'),
          ],
        },
      },
    ],
  },
] as Array<RouteRecordRaw>;
