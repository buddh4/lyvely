import { effectScope, reactive, watch, type InjectionKey } from 'vue';
import { storeToRefs } from 'pinia';
import { formatDate, toTimingId, type CalendarInterval } from '@lyvely/dates';
import { UserStrategy } from '@lyvely/core/shared';
import {
  canWriteContent,
  useAuthStore,
  useGlobalDialogStore,
  useLiveStore,
  useWorkspaceStore,
  type IContentFilter,
  type IDragEvent,
} from '@lyvely/web';
import {
  useCalendarPlan,
  useCalendarPlanStore,
  type CalendarPlanClient,
  type IMoveEntryEvent,
} from '@lyvely/calendar-plan/web';
import type { CalendarPlanEntry } from '@lyvely/calendar-plan/shared';
import type {
  DataPoint,
  DataPointValueInput,
  SharedDataPointEvent,
  TimeSeriesConfig,
  UserDataPointEvent,
} from '../shared';

export type TimeSeriesEntry = CalendarPlanEntry<string, TimeSeriesConfig, unknown>;

/** The `calendarPlanProcedures` and `timeSeriesProcedures` of a module. */
export interface TimeSeriesClient<
  TModel extends TimeSeriesEntry,
> extends CalendarPlanClient<TModel> {
  dataPoints(input: { wid: string; date: string }): Promise<DataPoint[]>;
  updateDataPoint(input: {
    wid: string;
    cid: string;
    date: string;
    value: DataPointValueInput;
  }): Promise<DataPoint>;
  startTimer(input: { wid: string; cid: string; date: string }): Promise<DataPoint>;
  stopTimer(input: { wid: string; cid: string; date: string }): Promise<DataPoint>;
}

export interface TimeSeriesPlanOptions<TModel extends TimeSeriesEntry> {
  type: string;
  /** Prefix of the module's live events. */
  moduleId: string;
  client: TimeSeriesClient<TModel>;
}

/** What the generic time series components use of a module's plan store, see `TIME_SERIES_PLAN`. */
export interface TimeSeriesPlanView<TModel extends TimeSeriesEntry = TimeSeriesEntry> {
  filter: IContentFilter;
  loadModels(): Promise<void>;
  loadDataPoints(): Promise<void>;
  startWatch(): () => void;
  reset(): Promise<void>;
  isEmpty(): boolean;
  createItem(interval?: CalendarInterval): Promise<TModel | undefined>;
  getModels(interval: CalendarInterval): TModel[];
  sort(event: IDragEvent | IMoveEntryEvent): Promise<void>;
  selectTag(tagId: string): void;
  getDataPoint(model: TModel): DataPoint | undefined;
  canRecord(model: TModel): boolean;
  updateValue(model: TModel, value: DataPointValueInput): Promise<void>;
  startTimer(model: TModel): Promise<void>;
  stopTimer(model: TModel): Promise<void>;
}

/** Provides a module's plan store to the generic time series components. */
export const TIME_SERIES_PLAN: InjectionKey<TimeSeriesPlanView<any>> = Symbol('time-series-plan');

const keyOf = (cid: string, tid: string, uid: string | null) => `${cid}|${tid}|${uid ?? ''}`;

/**
 * A calendar plan of time series content with its values in the periods of the plan's date: shared values and
 * the viewer's own. Meant as the setup of a module's store.
 */
export function useTimeSeriesPlan<TModel extends TimeSeriesEntry>(
  options: TimeSeriesPlanOptions<TModel>
) {
  const { client, moduleId } = options;
  const plan = useCalendarPlan<TModel>(options);
  const calendarPlanStore = useCalendarPlanStore();
  const workspaceStore = useWorkspaceStore();
  const { workspace, locale } = storeToRefs(workspaceStore);
  const authStore = useAuthStore();
  const dialog = useGlobalDialogStore();
  const dataPoints = reactive(new Map<string, DataPoint>());

  function setDataPoint(dataPoint: DataPoint) {
    dataPoints.set(keyOf(dataPoint.cid, dataPoint.tid, dataPoint.uid), dataPoint);
  }

  /** Loads the values of the periods containing the plan's date. */
  async function loadDataPoints() {
    const wid = workspace.value?.id;
    if (!wid) return;
    for (const dataPoint of await client.dataPoints({
      wid,
      date: formatDate(calendarPlanStore.date),
    })) {
      setDataPoint(dataPoint);
    }
  }

  async function loadModels() {
    await Promise.all([plan.loadModels(), loadDataPoints()]);
  }

  function onDataPoint(event: SharedDataPointEvent | UserDataPointEvent) {
    if (event.wid === workspace.value?.id) setDataPoint(event.dataPoint);
  }

  /** Follows changes of the content, its values in other sessions, and loads the values of a new date. */
  function startWatch() {
    const stopPlan = plan.startWatch();
    const scope = effectScope();
    scope.run(() =>
      watch(
        () => calendarPlanStore.date,
        () => loadDataPoints().catch(console.error)
      )
    );
    useLiveStore().on<any>(moduleId, 'dataPoint', onDataPoint);
    return () => {
      stopPlan();
      scope.stop();
      useLiveStore().off<any>(moduleId, 'dataPoint', onDataPoint);
    };
  }

  async function reset() {
    dataPoints.clear();
    await plan.reset();
  }

  /** The value of the content in the period of the plan's date, as the viewer sees it. */
  function getDataPoint(model: TModel): DataPoint | undefined {
    const { interval, userStrategy } = model.config;
    const tid = toTimingId(
      calendarPlanStore.date,
      interval,
      locale.value,
      workspaceStore.getSetting('calendar')
    );
    const uid = userStrategy === UserStrategy.PerUser ? (authStore.user?.id ?? null) : null;
    const dataPoint = dataPoints.get(keyOf(model.id, tid, uid));
    // Values entered with another value type don't fit the content's inputs anymore.
    return dataPoint?.valueType === model.config.valueType ? dataPoint : undefined;
  }

  /**
   * Whether the viewer may record a value on the plan's date: members their own values of per-user content, editors
   * shared values. Archived content and future periods take none.
   */
  function canRecord(model: TModel): boolean {
    if (model.meta.archived || calendarPlanStore.isInFuture) return false;
    return model.config.userStrategy === UserStrategy.PerUser
      ? workspaceStore.isMember()
      : canWriteContent(model);
  }

  async function call(
    model: TModel,
    request: (input: { wid: string; cid: string; date: string }) => Promise<DataPoint>
  ) {
    const wid = workspace.value?.id;
    if (!wid) return;
    try {
      setDataPoint(await request({ wid, cid: model.id, date: formatDate(calendarPlanStore.date) }));
    } catch (e) {
      console.error(e);
      dialog.showUnknownError();
    }
  }

  const updateValue = (model: TModel, value: DataPointValueInput) =>
    call(model, (input) => client.updateDataPoint({ ...input, value }));
  const startTimer = (model: TModel) => call(model, (input) => client.startTimer(input));
  const stopTimer = (model: TModel) => call(model, (input) => client.stopTimer(input));

  return {
    ...plan,
    loadModels,
    loadDataPoints,
    startWatch,
    reset,
    getDataPoint,
    canRecord,
    updateValue,
    startTimer,
    stopTimer,
  };
}
