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
  JOURNALS_MODULE_ID,
  JournalsFeature,
  JournalType,
  JOURNAL_VALUE_SERIES,
  type JournalModel,
} from '../shared';

export const ROUTE_JOURNALS_HOME_NAME = 'Journals';
export * from './journals.store';
import { useJournalsClient } from './journals.store';

/** Journals planned in intervals, recording a number, time, text or selection per period. */
export const journalsModule = (): IModule => ({
  id: JOURNALS_MODULE_ID,
  icon: 'journal',
  dependencies: [timeSeriesModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: ROUTE_JOURNALS_HOME_NAME,
      path: workspacePath('/journals'),
      meta: {
        feature: JournalsFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('journals.title'),
      },
      component: () => import('./components/JournalsView.vue'),
    },
  ],
  init: () => {
    registerChartSeriesType({
      type: JOURNAL_VALUE_SERIES,
      label: 'journals.charts.value.label',
      contentOptions: async (wid) =>
        (await useJournalsClient().plan({ wid }))
          .filter(({ config }) => config.valueType === 'number' || config.valueType === 'timer')
          .map(({ id, content }) => ({ value: id, label: { plain: content.title ?? '' } })),
    });

    for (const [menu, id] of [
      [MENU_WORKSPACE_DRAWER, 'workspace-journals'],
      [MENU_WORKSPACE_MOBILE_FOOTER, 'workspace-journals-footer'],
    ] as const) {
      registerMenuEntry(menu, {
        id,
        moduleId: JOURNALS_MODULE_ID,
        text: 'journals.title',
        sortOrder: 1540,
        feature: JournalsFeature.id,
        icon: 'journal',
        to: { name: ROUTE_JOURNALS_HOME_NAME },
      });
    }

    registerContentType({
      definition: JournalType,
      moduleId: JOURNALS_MODULE_ID,
      name: translation('journals.name'),
      icon: 'journal',
      route: { name: ROUTE_JOURNALS_HOME_NAME },
      interfaces: {
        upsert: {
          createModel: (init) => ({
            title: init?.title ?? '',
            text: init?.text ?? '',
            interval: init?.interval ?? CalendarInterval.Daily,
            userStrategy: UserStrategy.Shared,
            valueType: 'number',
            inputType: 'range',
            min: 5,
            optimal: 6,
            max: 10,
            options: [],
            allowOther: false,
          }),
          editModel: ({ content, config }: JournalModel) => ({
            title: content.title ?? '',
            text: content.text ?? '',
            interval: config.interval,
            userStrategy: config.userStrategy,
            valueType: config.valueType,
            inputType: config.inputType,
            min: config.min,
            optimal: config.optimal,
            max: config.max,
            options: [...(config.options ?? [])],
            allowOther: config.allowOther ?? false,
          }),
          component: () => import('./components/UpsertJournalModal.vue'),
        },
        stream: {
          details: () => import('./components/JournalDetails.vue'),
        },
      },
    });
  },
});
