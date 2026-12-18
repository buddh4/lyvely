import { registerComponentStackEntry, registerMenuEntry } from '@lyvely/ui';
import {
  LAYOUT_WORKSPACE,
  MENU_WORKSPACE_DRAWER,
  MENU_WORKSPACE_MOBILE_FOOTER,
  registerContentType,
  STACK_CONTENT_DETAILS_HEAD_ADDITION,
  type IContentDetailsHeadAdditionStackSpec,
  t,
  translation,
  workspacePath,
  type IModule,
} from '@lyvely/web';
import { CalendarInterval } from '@lyvely/dates';
import { calendarPlanModule } from '@lyvely/calendar-plan/web';
import { ROUTE_MILESTONES_HOME_NAME } from './milestones.constants';
import {
  MILESTONES_MODULE_ID,
  MilestonesFeature,
  MilestoneType,
  type MilestoneModel,
} from '../shared';

export { ROUTE_MILESTONES_HOME_NAME };
export * from './milestones.store';
export * from './milestone-relations.store';

/** Milestones planned in intervals, shown in a calendar plan. */
export const milestonesModule = (): IModule => ({
  id: MILESTONES_MODULE_ID,
  icon: 'target',
  dependencies: [calendarPlanModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: ROUTE_MILESTONES_HOME_NAME,
      path: workspacePath('/milestones'),
      meta: {
        feature: MilestonesFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('milestones.title'),
      },
      component: () => import('./components/MilestonesView.vue'),
    },
  ],
  init: () => {
    for (const [menu, id] of [
      [MENU_WORKSPACE_DRAWER, 'workspace-milestones'],
      [MENU_WORKSPACE_MOBILE_FOOTER, 'workspace-milestones-footer'],
    ] as const) {
      registerMenuEntry(menu, {
        id,
        moduleId: MILESTONES_MODULE_ID,
        text: 'milestones.title',
        sortOrder: 1530,
        feature: MilestonesFeature.id,
        icon: 'target',
        to: { name: ROUTE_MILESTONES_HOME_NAME },
      });
    }

    registerContentType({
      definition: MilestoneType,
      moduleId: MILESTONES_MODULE_ID,
      name: translation('milestones.name'),
      icon: 'target',
      route: { name: ROUTE_MILESTONES_HOME_NAME },
      interfaces: {
        upsert: {
          createModel: (init) => ({
            title: init?.title ?? '',
            text: init?.text ?? '',
            interval: init?.interval ?? CalendarInterval.Unscheduled,
          }),
          editModel: (milestone: MilestoneModel) => ({
            title: milestone.content.title ?? '',
            text: milestone.content.text ?? '',
            interval: milestone.config.interval,
          }),
          component: () => import('./components/EditMilestoneModal.vue'),
        },
        stream: {
          details: () => import('./components/MilestoneDetails.vue'),
        },
      },
    });

    registerComponentStackEntry<IContentDetailsHeadAdditionStackSpec>(
      STACK_CONTENT_DETAILS_HEAD_ADDITION,
      {
        id: 'milestone-chooser',
        component: () => import('./components/MilestoneDropdown.vue'),
        sortOrder: 100,
      }
    );
  },
});
