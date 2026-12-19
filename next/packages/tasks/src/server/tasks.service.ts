import { and, eq, inArray, isNull } from 'drizzle-orm';
import { workspaceTimingId } from '@lyvely/calendar-plan/server';
import {
  addScore,
  content,
  crudTransaction,
  fail,
  ok,
  setContentParts,
  toContentModel,
  workspaces,
  type ContentRow,
  type Db,
  type LyvelyPlatform,
  type Result,
  type SessionUser,
  type WorkspaceContext,
  type WorkspaceRow,
} from '@lyvely/core/server';
import {
  emptyTimer,
  isTimerStarted,
  stopTimer,
  UserStrategy,
  type Timer,
} from '@lyvely/core/shared';
import {
  getTaskDone,
  type TaskConfig,
  type TaskDoneResult,
  type TaskModel,
  type TaskState,
  type TaskUserState,
} from '../shared';
import { taskUserStates, type TaskUserStateRow } from './tasks.tables';

type TaskContext = WorkspaceContext & { user: SessionUser };

/** Identifies a user's state of a task. */
interface UserStateKey {
  wid: string;
  oid: string | null;
  cid: string;
  uid: string;
}

const toUserState = (cid: string, row?: TaskUserStateRow): TaskUserState => ({
  cid,
  done: row?.doneTid ?? null,
  timer: row?.timer ?? emptyTimer(),
});

const keyOf = (context: TaskContext, task: ContentRow): UserStateKey => ({
  wid: context.workspace.id,
  oid: context.workspace.oid,
  cid: task.id,
  uid: context.user.id,
});

/** The user's own states of the tasks of a workspace. */
export async function listUserStates(
  db: Db,
  query: { wid: string; uid: string; cids?: string[] }
): Promise<TaskUserState[]> {
  const rows = await db
    .select()
    .from(taskUserStates)
    .where(
      and(
        eq(taskUserStates.wid, query.wid),
        eq(taskUserStates.uid, query.uid),
        query.cids ? inArray(taskUserStates.cid, query.cids) : undefined
      )
    );
  return rows.map((row) => toUserState(row.cid, row));
}

async function findUserState(
  db: Db,
  cid: string,
  uid: string
): Promise<TaskUserStateRow | undefined> {
  const [row] = await db
    .select()
    .from(taskUserStates)
    .where(and(eq(taskUserStates.cid, cid), eq(taskUserStates.uid, uid)))
    .limit(1);
  return row;
}

async function saveUserState(
  db: Db,
  platform: LyvelyPlatform,
  key: UserStateKey,
  changes: Partial<Pick<TaskUserStateRow, 'doneTid' | 'doneAt' | 'timer'>>
): Promise<TaskUserState> {
  const row = await crudTransaction(db, platform, ({ crud }) =>
    crud.upsert(taskUserStates, {
      values: { ...key, ...changes },
      onConflict: { target: [taskUserStates.cid, taskUserStates.uid], set: changes },
    })
  );
  return toUserState(key.cid, row);
}

/** The period of the task's interval containing `date`, in the workspace's calendar. */
export function taskTimingId(task: ContentRow, date: string, workspace: WorkspaceRow): string {
  return workspaceTimingId(date, (task.config as TaskConfig).interval, workspace);
}

/**
 * Closes a task for the period containing `date`, or opens it again. A shared task changes for everyone, a per-user
 * task only for the viewer. Closing stops the viewer's timer. The task's score is added when it gets closed and
 * taken back when it gets opened.
 */
export async function setTaskDone(
  context: TaskContext,
  task: ContentRow,
  date: string,
  done: boolean
): Promise<
  Result<{ result: TaskDoneResult; userState?: TaskUserState }, 'not_found' | 'conflict'>
> {
  const { db, platform, workspace, user } = context;

  return crudTransaction(db, platform, async ({ tx }) => {
    // Lock and reload the task row so state transitions use the latest committed config/state.
    const [freshTask] = await tx
      .select()
      .from(content)
      .where(and(eq(content.id, task.id), isNull(content.deletedAt)))
      .for('update');
    if (!freshTask) return fail('not_found');

    const config = freshTask.config as TaskConfig;
    if (config.userStrategy !== (task.config as TaskConfig).userStrategy) return fail('conflict');
    const key = keyOf(context, freshTask);
    const tid = done ? taskTimingId(freshTask, date, workspace) : null;
    const current = await findUserState(tx, freshTask.id, user.id);
    const wasDone = !!getTaskDone(
      toContentModel(freshTask) as TaskModel,
      toUserState(freshTask.id, current)
    );
    const timer =
      done && current && isTimerStarted(current.timer) ? { timer: stopTimer(current.timer) } : {};
    let userState: TaskUserState | undefined;

    if (config.userStrategy === UserStrategy.PerUser) {
      userState = await saveUserState(tx, platform, key, {
        doneTid: tid,
        doneAt: done ? new Date() : null,
        ...timer,
      });
    } else {
      const state = freshTask.state as TaskState;
      const at = new Date().toISOString();
      await setContentParts<string, TaskConfig, TaskState>({ ...context, db: tx }, freshTask, {
        state: { ...state, done: tid ? { tid, uid: user.id, at } : null },
      });
      if (timer.timer) {
        userState = await saveUserState(tx, platform, key, timer);
      }
    }

    let score: number;
    if (wasDone !== done && config.score) {
      const points = done ? config.score : -config.score;
      score = await addScore(tx, platform, {
        wid: workspace.id,
        oid: workspace.oid,
        uid: user.id,
        cid: freshTask.id,
        points,
        date,
      });
    } else {
      const [ws] = await tx
        .select({ score: workspaces.score })
        .from(workspaces)
        .where(eq(workspaces.id, workspace.id));
      score = ws?.score ?? workspace.score;
    }

    return ok({ result: { done: tid, score }, userState });
  });
}

/** Changes the viewer's timer of a task. */
export async function changeTaskTimer(
  context: TaskContext,
  task: ContentRow,
  change: (timer: Timer) => Timer
): Promise<TaskUserState> {
  const current = await findUserState(context.db, task.id, context.user.id);
  return saveUserState(context.db, context.platform, keyOf(context, task), {
    timer: change(current?.timer ?? emptyTimer()),
  });
}

/** Whether the viewer closed each task, as milestone progress: 1 if closed, 0 if open. */
export async function getTasksProgress(
  db: Db,
  tasks: ContentRow[],
  uid: string | null
): Promise<Map<string, number>> {
  const states =
    uid && tasks.length
      ? await listUserStates(db, { wid: tasks[0]!.wid, uid, cids: tasks.map((task) => task.id) })
      : [];
  const byCid = new Map(states.map((state) => [state.cid, state]));
  return new Map(
    tasks.map((task) => [
      task.id,
      getTaskDone(toContentModel(task) as TaskModel, byCid.get(task.id)) ? 1 : 0,
    ])
  );
}

export async function deleteUserStates(
  db: Db,
  platform: LyvelyPlatform,
  cid: string
): Promise<void> {
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.delete(taskUserStates, eq(taskUserStates.cid, cid));
  });
}
