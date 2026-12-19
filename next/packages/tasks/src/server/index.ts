import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  authedProcedure,
  content,
  contentCrud,
  contentProcedure,
  ContentWritePolicy,
  defineModule,
  findMigrations,
  requireFeature,
  requireWorkspace,
  tableEvent,
  unwrapOrThrow,
  type ContentPolicyContext,
  type SessionUser,
} from '@lyvely/core/server';
import {
  hasRole,
  setTimerTotal,
  startTimer,
  stopTimer,
  TimerValueInput,
  UserStrategy,
  zId,
  type Timer,
} from '@lyvely/core/shared';
import { calendarPlanProcedures, loadTimingLocale } from '@lyvely/calendar-plan/server';
import { registerMilestoneProgress } from '@lyvely/milestones/server';
import {
  TASKS_MODULE_ID,
  TaskDateInput,
  TasksFeature,
  TaskType,
  type TaskConfig,
  type TaskDoneResult,
  type TaskUserState,
  type TaskUserStateEvent,
} from '../shared';
import {
  changeTaskTimer,
  deleteUserStates,
  getTasksProgress,
  listUserStates,
  setTaskDone,
} from './tasks.service';

export * from './tasks.tables';
export * from './tasks.service';

type TaskProcedureContext = ContentPolicyContext & { user: SessionUser };

/**
 * Members close per-user tasks and track time on any task for themselves; closing a shared task changes it for
 * everyone, so it needs the right to edit it.
 */
async function assertCanChange(context: TaskProcedureContext, shared: boolean) {
  const allowed = shared
    ? await context.platform.checkPolicy(ContentWritePolicy, context)
    : hasRole(context.role, 'member');
  if (!allowed) throw new ORPCError('FORBIDDEN');
}

function publishUserState(context: TaskProcedureContext, state: TaskUserState) {
  context.platform.live.publishUserEvent<TaskUserStateEvent>({
    kind: 'tasks.userState',
    uid: context.user.id,
    wid: context.workspace.id,
    state,
  });
}

async function closeOrOpen(
  context: TaskProcedureContext,
  date: string,
  done: boolean
): Promise<TaskDoneResult> {
  const shared = (context.content.config as TaskConfig).userStrategy === UserStrategy.Shared;
  await assertCanChange(context, shared);
  const { result, userState } = unwrapOrThrow(
    await setTaskDone(context, context.content, date, done),
    {
      not_found: { code: 'NOT_FOUND', message: 'Task not found' },
      conflict: { code: 'CONFLICT', message: 'Task configuration changed; please retry' },
    }
  );
  if (userState) publishUserState(context, userState);
  return result;
}

async function changeTimer(
  context: TaskProcedureContext,
  change: (timer: Timer) => Timer
): Promise<Timer> {
  await assertCanChange(context, false);
  const state = await changeTaskTimer(context, context.content, change);
  publishUserState(context, state);
  return state.timer;
}

export const tasksModule = defineModule({
  id: TASKS_MODULE_ID,
  contentTypes: [TaskType],
  migrations: findMigrations(import.meta.url),
  router: {
    ...contentCrud(TaskType),
    ...calendarPlanProcedures(TaskType),

    /** The viewer's own states of the workspace's tasks. */
    userStates: authedProcedure
      .input(z.object({ wid: zId }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(TasksFeature))
      .handler(({ context }) =>
        listUserStates(context.db, { wid: context.workspace.id, uid: context.user.id })
      ),

    /** Closes the task for the period of its interval containing `date`. */
    setDone: contentProcedure(TaskType, 'read', TaskDateInput.shape).handler(({ context, input }) =>
      closeOrOpen(context, (input as z.infer<typeof TaskDateInput>).date, true)
    ),

    /** Opens a closed task again. */
    setUndone: contentProcedure(TaskType, 'read', TaskDateInput.shape).handler(
      ({ context, input }) =>
        closeOrOpen(context, (input as z.infer<typeof TaskDateInput>).date, false)
    ),

    startTimer: contentProcedure(TaskType, 'read', {}).handler(({ context }) =>
      changeTimer(context, (timer) => startTimer(timer))
    ),

    stopTimer: contentProcedure(TaskType, 'read', {}).handler(({ context }) =>
      changeTimer(context, (timer) => stopTimer(timer))
    ),

    /** Sets the tracked time in milliseconds. */
    updateTimer: contentProcedure(TaskType, 'read', TimerValueInput.shape).handler(
      ({ context, input }) =>
        changeTimer(context, (timer) =>
          setTimerTotal(timer, (input as z.infer<typeof TimerValueInput>).value)
        )
    ),
  },
  async setup(platform) {
    await loadTimingLocale();
    registerMilestoneProgress(platform, TaskType.type, (tasks, { db, user }) =>
      getTasksProgress(db, tasks, user?.id ?? null)
    );
    // Content is soft-deleted, so the foreign key cascade doesn't fire; clean up through the event instead.
    platform.events.on(tableEvent(content, 'deleted'), async ({ db, row, soft }) => {
      if (soft && row.type === TaskType.type) {
        await deleteUserStates(db, platform, row.id);
      }
    });
  },
});
