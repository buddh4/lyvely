import { effectScope, reactive, watch } from 'vue';
import { defineStore, storeToRefs } from 'pinia';
import { CalendarInterval, formatDate, toTimingId } from '@lyvely/dates';
import { UserStrategy, type Timer } from '@lyvely/core/shared';
import {
  useAuthStore,
  useGlobalDialogStore,
  useLiveStore,
  useWorkspaceStore,
  v2,
  type IDragEvent,
} from '@lyvely/web';
import {
  dragEventToMoveEvent,
  useCalendarPlan,
  useCalendarPlanStore,
  type IMoveEntryEvent,
} from '@lyvely/calendar-plan/web';
import {
  getTaskDone,
  TASKS_MODULE_ID,
  TaskType,
  type TaskDoneResult,
  type TaskModel,
  type TaskUserState,
  type TaskUserStateEvent,
} from '../shared';
import type { tasksModule } from '../server';

/** Closed tasks shown per interval before "show more". */
const MAX_DONE_TASKS = 2;

export const useTasksClient = () => v2().module<typeof tasksModule>(TASKS_MODULE_ID);

/** The tasks of the active workspace by interval, with the viewer's own state of each task. */
export const useTaskCalendarPlanStore = defineStore('task-calendar-plan', () => {
  const client = useTasksClient();
  const calendarPlanStore = useCalendarPlanStore();
  const workspaceStore = useWorkspaceStore();
  const { workspace, locale } = storeToRefs(workspaceStore);
  const { isAuthenticated } = storeToRefs(useAuthStore());
  const dialog = useGlobalDialogStore();
  const plan = useCalendarPlan<TaskModel>({ type: TaskType.type, client });

  const userStates = reactive(new Map<string, TaskUserState>());
  let userStatesLoaded: string | undefined;

  /** Loads the viewer's own states once per workspace. */
  async function loadUserStates(force = false) {
    const wid = workspace.value?.id;
    if (!wid || !isAuthenticated.value || (!force && userStatesLoaded === wid)) return;
    userStatesLoaded = wid;
    const states = await client.userStates({ wid });
    userStates.clear();
    for (const state of states) userStates.set(state.cid, state);
  }

  async function loadModels() {
    await Promise.all([plan.loadModels(), loadUserStates()]);
  }

  function onUserState(event: TaskUserStateEvent) {
    if (event.wid === workspace.value?.id) userStates.set(event.state.cid, event.state);
  }

  /** Follows changes of the tasks, and of the viewer's own states in other sessions. */
  function startWatch() {
    const stopPlan = plan.startWatch();
    const scope = effectScope();
    scope.run(() =>
      watch(
        () => workspace.value?.id,
        () => loadUserStates()
      )
    );
    useLiveStore().on<any>(TASKS_MODULE_ID, 'userState', onUserState);
    return () => {
      stopPlan();
      scope.stop();
      useLiveStore().off<any>(TASKS_MODULE_ID, 'userState', onUserState);
    };
  }

  function getUserState(task: TaskModel): TaskUserState | undefined {
    return userStates.get(task.id);
  }

  /** The timing id the task is closed for, as the viewer sees it. */
  function getDone(task: TaskModel): string | null {
    return getTaskDone(task, getUserState(task));
  }

  function getTimer(task: TaskModel): Timer {
    return getUserState(task)?.timer ?? { spans: [] };
  }

  function getTimingId(interval: CalendarInterval) {
    return toTimingId(
      calendarPlanStore.date,
      interval,
      locale.value,
      workspaceStore.getSetting('calendar')
    );
  }

  /**
   * Open tasks and those closed for the shown period of the interval. Without `showAll`, only the first closed
   * ones; see `hasMore`.
   */
  function getTasks(interval: CalendarInterval, showAll = false): TaskModel[] {
    const tid = getTimingId(interval);
    const tasks = plan.getModels(interval).filter((task) => {
      const done = getDone(task);
      return !done || done === tid;
    });
    if (showAll) return tasks;
    let doneCount = 0;
    return tasks.filter((task) => !getDone(task) || doneCount++ < MAX_DONE_TASKS);
  }

  /** Moves an open task; closed tasks are listed after the open ones and don't count for the position. */
  function sort(event: IDragEvent | IMoveEntryEvent) {
    const { toInterval } = dragEventToMoveEvent(event);
    return plan.sort(
      event,
      getTasks(toInterval, true).filter((task) => !getDone(task))
    );
  }

  function hasMore(interval: CalendarInterval) {
    return getTasks(interval, true).filter((task) => getDone(task)).length > MAX_DONE_TASKS;
  }

  function applyDone(task: TaskModel, result: TaskDoneResult) {
    if (task.config.userStrategy === UserStrategy.PerUser) {
      userStates.set(task.id, {
        ...(getUserState(task) ?? { cid: task.id, timer: { spans: [] } }),
        done: result.done,
      });
    } else {
      // Shows the change right away; the synced task follows.
      task.state.done = result.done
        ? { tid: result.done, uid: '', at: new Date().toISOString() }
        : null;
    }
    workspaceStore.updateScore(result.score);
  }

  async function setTaskSelection(task: TaskModel, done: boolean) {
    const wid = workspace.value?.id;
    if (!wid) return;
    try {
      const input = { wid, cid: task.id, date: formatDate(calendarPlanStore.date) };
      applyDone(task, await (done ? client.setDone(input) : client.setUndone(input)));
    } catch (e) {
      console.error(e);
      dialog.showUnknownError();
    }
  }

  async function changeTimer(task: TaskModel, change: (wid: string) => Promise<Timer>) {
    const wid = workspace.value?.id;
    if (!wid) return;
    try {
      const timer = await change(wid);
      userStates.set(task.id, { ...(getUserState(task) ?? { cid: task.id, done: null }), timer });
    } catch (e) {
      console.error(e);
      dialog.showUnknownError();
    }
  }

  const startTimer = (task: TaskModel) =>
    changeTimer(task, (wid) => client.startTimer({ wid, cid: task.id }));
  const stopTimer = (task: TaskModel) =>
    changeTimer(task, (wid) => client.stopTimer({ wid, cid: task.id }));
  const updateTimer = (task: TaskModel, value: number) =>
    changeTimer(task, (wid) => client.updateTimer({ wid, cid: task.id, value }));

  return {
    ...plan,
    loadModels,
    loadUserStates,
    startWatch,
    sort,
    getDone,
    getTimer,
    getTasks,
    hasMore,
    setTaskSelection,
    startTimer,
    stopTimer,
    updateTimer,
  };
});
