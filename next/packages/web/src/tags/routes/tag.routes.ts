import { translation } from '../../i18n';
import { workspacePath } from '../../workspaces';
import { RouteRecordRaw } from 'vue-router';

export default [
  {
    path: workspacePath('/tags'),
    name: 'Tags',
    meta: {
      layout: 'workspace',
      title: translation('tags.title'),
    },
    component: () => import('../views/WorkspaceTagsView.vue'),
  },
] as Array<RouteRecordRaw>;
