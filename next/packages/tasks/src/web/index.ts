import { registerMenuEntry } from '@lyvely/ui';
import {
  LAYOUT_WORKSPACE,
  MENU_WORKSPACE_DRAWER,
  MENU_WORKSPACE_MOBILE_FOOTER,
  registerContentType,
  t,
  translation,
  workspacePath,
  type IModule,
} from '@lyvely/web';
import { CalendarInterval } from '@lyvely/dates';
import { UserStrategy } from '@lyvely/core/shared';
import { calendarPlanModule } from '@lyvely/calendar-plan/web';
import { ROUTE_TASKS_HOME_NAME } from './tasks.constants';
import { TASKS_MODULE_ID, TasksFeature, TaskType, type TaskModel } from '../shared';

export { ROUTE_TASKS_HOME_NAME };
export * from './tasks.store';

/** Tasks planned in intervals, shown in a calendar plan. */
export const tasksModule = (): IModule => ({
  id: TASKS_MODULE_ID,
  icon: 'task',
  dependencies: [calendarPlanModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: ROUTE_TASKS_HOME_NAME,
      path: workspacePath('/tasks'),
      meta: {
        feature: TasksFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('tasks.title'),
      },
      component: () => import('./components/TasksView.vue'),
    },
  ],
  init: () => {
    for (const [menu, id] of [
      [MENU_WORKSPACE_DRAWER, 'workspace-tasks'],
      [MENU_WORKSPACE_MOBILE_FOOTER, 'workspace-tasks-footer'],
    ] as const) {
      registerMenuEntry(menu, {
        id,
        moduleId: TASKS_MODULE_ID,
        text: 'tasks.title',
        sortOrder: 1520,
        feature: TasksFeature.id,
        icon: 'task',
        iconBindings: { class: 'w-6' },
        to: { name: ROUTE_TASKS_HOME_NAME },
      });
    }

    registerContentType({
      definition: TaskType,
      moduleId: TASKS_MODULE_ID,
      name: translation('tasks.name'),
      icon: 'task',
      route: { name: ROUTE_TASKS_HOME_NAME },
      interfaces: {
        upsert: {
          createModel: (init) => ({
            title: init?.title ?? '',
            text: init?.text ?? '',
            interval: init?.interval ?? CalendarInterval.Daily,
            score: 1,
            userStrategy: UserStrategy.Shared,
          }),
          editModel: (task: TaskModel) => ({
            title: task.content.title ?? '',
            text: task.content.text ?? '',
            interval: task.config.interval,
            score: task.config.score,
            userStrategy: task.config.userStrategy,
          }),
          component: () => import('./components/UpsertTaskModal.vue'),
        },
        stream: {
          details: () => import('./components/TaskDetails.vue'),
        },
      },
    });
  },
});
