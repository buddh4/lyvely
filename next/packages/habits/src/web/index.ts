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
import { timeSeriesModule } from '@lyvely/time-series/web';
import { registerChartSeriesType } from '@lyvely/analytics/web';
import {
  HABITS_MODULE_ID,
  HabitsFeature,
  HabitType,
  HABIT_VALUE_SERIES,
  type HabitModel,
} from '../shared';

export const ROUTE_HABITS_HOME_NAME = 'Habits';
export * from './habits.store';
import { useHabitsClient } from './habits.store';

/** Habits planned in intervals, with a value per period. */
export const habitsModule = (): IModule => ({
  id: HABITS_MODULE_ID,
  icon: 'habit',
  dependencies: [timeSeriesModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: ROUTE_HABITS_HOME_NAME,
      path: workspacePath('/habits'),
      meta: {
        feature: HabitsFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('habits.title'),
      },
      component: () => import('./components/HabitsView.vue'),
    },
  ],
  init: () => {
    registerChartSeriesType({
      type: HABIT_VALUE_SERIES,
      label: 'habits.charts.value.label',
      contentOptions: async (wid) =>
        (await useHabitsClient().plan({ wid }))
          .filter(({ config }) => config.valueType === 'number' || config.valueType === 'timer')
          .map(({ id, content }) => ({ value: id, label: { plain: content.title ?? '' } })),
    });

    for (const [menu, id] of [
      [MENU_WORKSPACE_DRAWER, 'workspace-habits'],
      [MENU_WORKSPACE_MOBILE_FOOTER, 'workspace-habits-footer'],
    ] as const) {
      registerMenuEntry(menu, {
        id,
        moduleId: HABITS_MODULE_ID,
        text: 'habits.title',
        sortOrder: 1510,
        feature: HabitsFeature.id,
        icon: 'habit',
        to: { name: ROUTE_HABITS_HOME_NAME },
      });
    }

    registerContentType({
      definition: HabitType,
      moduleId: HABITS_MODULE_ID,
      name: translation('habits.name'),
      icon: 'habit',
      route: { name: ROUTE_HABITS_HOME_NAME },
      interfaces: {
        upsert: {
          createModel: (init) => ({
            title: init?.title ?? '',
            text: init?.text ?? '',
            interval: init?.interval ?? CalendarInterval.Daily,
            userStrategy: UserStrategy.Shared,
            valueType: 'number',
            inputType: 'checkbox',
            min: 0,
            optimal: 0,
            max: 3,
            score: 1,
          }),
          editModel: ({ content, config }: HabitModel) => ({
            title: content.title ?? '',
            text: content.text ?? '',
            interval: config.interval,
            userStrategy: config.userStrategy,
            valueType: config.valueType,
            inputType: config.inputType,
            min: config.min,
            optimal: config.optimal,
            max: config.max,
            score: config.score,
          }),
          component: () => import('./components/UpsertHabitModal.vue'),
        },
        stream: {
          details: () => import('./components/HabitDetails.vue'),
        },
      },
    });
  },
});
