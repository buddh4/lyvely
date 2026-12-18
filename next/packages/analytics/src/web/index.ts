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
import {
  ANALYTICS_MODULE_ID,
  AnalyticsFeature,
  ChartSeriesTypes,
  ChartType,
  type ChartModel,
} from '../shared';
import { registerChartSeriesType } from './chart-series.registry';

export * from './chart-series.registry';
export * from './analytics.client';
export { default as TimeSeriesChart } from './components/TimeSeriesChart.vue';

export const ROUTE_ANALYTICS_HOME_NAME = 'Analytics';

/** Charts of the workspace score and of habit and journal values. */
export const analyticsModule = (): IModule => ({
  id: ANALYTICS_MODULE_ID,
  icon: 'statistics',
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: ROUTE_ANALYTICS_HOME_NAME,
      path: workspacePath('/analytics'),
      meta: {
        feature: AnalyticsFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('analytics.title'),
      },
      component: () => import('./components/AnalyticsView.vue'),
    },
  ],
  init: () => {
    for (const [menu, id] of [
      [MENU_WORKSPACE_DRAWER, 'workspace-analytics'],
      [MENU_WORKSPACE_MOBILE_FOOTER, 'workspace-analytics-footer'],
    ] as const) {
      registerMenuEntry(menu, {
        id,
        moduleId: ANALYTICS_MODULE_ID,
        text: 'analytics.title',
        sortOrder: 1600,
        feature: AnalyticsFeature.id,
        icon: 'statistics',
        to: { name: ROUTE_ANALYTICS_HOME_NAME },
      });
    }

    registerChartSeriesType({
      type: ChartSeriesTypes.WorkspaceScore,
      label: 'analytics.series.types.workspace-score',
      tags: true,
    });
    registerChartSeriesType({
      type: ChartSeriesTypes.UserScore,
      label: 'analytics.series.types.user-score',
      tags: true,
      members: true,
    });

    registerContentType({
      definition: ChartType,
      moduleId: ANALYTICS_MODULE_ID,
      name: translation('analytics.name'),
      icon: 'statistics',
      route: { name: ROUTE_ANALYTICS_HOME_NAME },
      interfaces: {
        upsert: {
          createModel: (init) => ({ title: init?.title ?? '', text: init?.text ?? '', series: [] }),
          editModel: ({ content, config }: ChartModel) => ({
            title: content.title ?? '',
            text: content.text ?? '',
            series: structuredClone(config.series),
          }),
          component: () => import('./components/UpsertChartModal.vue'),
        },
        stream: {
          details: () => import('./components/ChartDetails.vue'),
        },
      },
    });
  },
});
