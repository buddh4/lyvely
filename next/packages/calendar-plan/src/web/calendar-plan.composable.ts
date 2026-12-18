import { effectScope, ref, toRaw, watch, type Ref } from 'vue';
import { storeToRefs } from 'pinia';
import { CalendarInterval, getCalendarIntervalArray } from '@lyvely/dates';
import {
  ContentFilter,
  loadingStatus,
  useContentCreateStore,
  useGlobalDialogStore,
  useLiveEntities,
  useStatus,
  useWorkspaceStore,
  type ICreateContentInitOptions,
  type IDragEvent,
} from '@lyvely/web';
import type { CalendarPlanEntry, CalendarPlanSortResult } from '../shared';
import { CalendarPlanCache } from './calendar-plan.cache';
import { dragEventToMoveEvent, type IMoveEntryEvent } from './calendar-plan.utils';
import { useCalendarPlanItem } from './calendar-plan-item.composable';

/** The `calendarPlanProcedures` of a module. */
export interface CalendarPlanClient<TModel extends CalendarPlanEntry> {
  plan(input: { wid: string; archived?: boolean }): Promise<TModel[]>;
  sort(input: {
    wid: string;
    cid: string;
    interval: CalendarInterval;
    attachToId?: string;
  }): Promise<CalendarPlanSortResult[]>;
}

export interface CalendarPlanOptions<TModel extends CalendarPlanEntry> {
  /** The content type of the entries. */
  type: string;
  client: CalendarPlanClient<TModel>;
}

/**
 * The entries of a content type in the active workspace, by interval. Meant as the setup of a module's store, so
 * the sections and items of the plan share it. `startWatch` follows changes while the plan is shown.
 */
export function useCalendarPlan<TModel extends CalendarPlanEntry>(
  options: CalendarPlanOptions<TModel>
) {
  const workspaceStore = useWorkspaceStore();
  const { workspace } = storeToRefs(workspaceStore);
  const { type, client } = options;

  const filter = ref(
    new ContentFilter<any>({ tagProvider: () => workspaceStore.getTags() as any })
  ) as Ref<ContentFilter<any>>;
  const cache = new CalendarPlanCache<TModel>();
  const status = useStatus();
  let loadedArchived: boolean | undefined;

  /** Loads the entries, archived ones if the filter shows them. */
  async function loadModels() {
    const wid = workspace.value?.id;
    if (!wid) return;
    const archived = !!filter.value.option('archived');
    try {
      const models = await loadingStatus(client.plan({ wid, archived }), status);
      cache.reset();
      cache.setModels(models);
      loadedArchived = archived;
    } catch (e) {
      console.error(e);
      useGlobalDialogStore().showUnknownError();
    }
  }

  /** Follows changes of the entries and the workspace until the returned function is called. */
  function startWatch() {
    const scope = effectScope();
    scope.run(() => {
      watch(
        () => workspace.value?.id,
        (wid, oldWid) => {
          if (wid !== oldWid) void reset().then(loadModels);
        }
      );
      watch(
        () => !!filter.value.option('archived'),
        (archived) => {
          if (archived !== loadedArchived) void loadModels();
        }
      );
      useLiveEntities(
        () => ({
          entity: 'content',
          scope: 'workspace',
          params: { wid: workspace.value?.id ?? '' },
          filter: [{ type }],
          snapshot: false,
        }),
        (change) => {
          if (change.type === 'resync') void loadModels();
          else if (change.type === 'remove') cache.removeModel(change.id);
          else setModel(structuredClone(toRaw(change.model)) as unknown as TModel);
        }
      );
    });
    return () => scope.stop();
  }

  async function reset() {
    status.resetStatus();
    cache.reset();
    loadedArchived = undefined;
    filter.value.reset();
  }

  function getModels(interval: CalendarInterval): TModel[] {
    return cache.getModelsByInterval(interval, filter.value);
  }

  function setModel(model: TModel) {
    if (model.wid === workspace.value?.id) cache.setModel(model);
  }

  function selectTag(tagId: string) {
    filter.value.setOption('tagId', tagId);
  }

  function isEmpty() {
    return cache.isEmpty();
  }

  /** Opens the create modal of the type for an interval and highlights the new entry. */
  async function createItem(
    interval = CalendarInterval.Daily,
    initOptions?: ICreateContentInitOptions
  ) {
    const model: TModel | undefined = await useContentCreateStore().createContentType(type, {
      interval,
      ...initOptions,
    });
    if (!model) return;
    setModel(model);
    void useCalendarPlanItem(model)
      .highlight()
      .catch(() => undefined);
    return model;
  }

  /** Moves an entry behind the entry it was dropped after, or to the top of the interval. */
  async function sort(evt: IDragEvent | IMoveEntryEvent, to?: TModel[]) {
    const moveEvent = dragEventToMoveEvent(evt);
    const model = cache.getModel(moveEvent.cid);
    const wid = workspace.value?.id;
    if (!model || !wid) return;

    to ??= getModels(moveEvent.toInterval);
    const isSameInterval = moveEvent.fromInterval === moveEvent.toInterval;
    const attachTo =
      moveEvent.newIndex > 0
        ? to[
            moveEvent.newIndex -
              (!isSameInterval || moveEvent.oldIndex > moveEvent.newIndex ? 1 : 0)
          ]
        : undefined;

    const oldInterval = model.config.interval;
    const oldSortOrder = model.meta.sortOrder;
    // Shows the new position right away instead of after the response.
    model.config.interval = moveEvent.toInterval;
    model.meta.sortOrder = attachTo ? (attachTo.meta.sortOrder ?? 0) + 0.1 : -0.5;

    try {
      const updates = await client.sort({
        wid,
        cid: model.id,
        interval: moveEvent.toInterval,
        attachToId: attachTo?.id,
      });
      for (const update of updates) {
        const entry = cache.getModel(update.id);
        if (entry) entry.meta.sortOrder = update.sortOrder;
      }
    } catch (e) {
      console.error(e);
      model.config.interval = oldInterval;
      model.meta.sortOrder = oldSortOrder;
      useGlobalDialogStore().showUnknownError();
    }
  }

  return {
    filter,
    status,
    reset,
    loadModels,
    getModels,
    setModel,
    selectTag,
    createItem,
    sort,
    startWatch,
    isEmpty,
    intervals: getCalendarIntervalArray(),
  };
}
