import { z } from 'zod';
import { CalendarInterval } from '@lyvely/dates';
import {
  defineContentType,
  defineFeature,
  definePermission,
  UserStrategy,
  UserStrategyInput,
  zDate,
  type ModelOf,
  type Timer,
  type UserLiveEvent,
} from '@lyvely/core/shared';
import { CalendarIntervalInput, type CalendarPlanConfig } from '@lyvely/calendar-plan/shared';

export const TASKS_MODULE_ID = 'tasks';

export const TasksFeature = defineFeature({
  id: 'tasks',
  moduleId: TASKS_MODULE_ID,
  type: 'workspace',
  title: 'tasks.features.tasks.name',
  description: 'tasks.features.tasks.description',
  enabledByDefault: true,
});

export const CreateTaskPermission = definePermission({
  id: 'tasks.create',
  moduleId: TASKS_MODULE_ID,
  type: 'workspace',
  name: 'tasks.permissions.task.create.name',
  default: 'member',
  min: 'admin',
  max: 'member',
});

export interface TaskConfig extends CalendarPlanConfig {
  /** Points added to the workspace score when the task is closed. */
  score: number;
  userStrategy: UserStrategy;
}

/** Who closed a shared task, and for which period of its interval. */
export interface TaskDone {
  /** Timing id of the period, see `toTimingId`. */
  tid: string;
  uid: string;
  /** ISO date time. */
  at: string;
}

/** Shared state; per-user tasks keep who closed them in `TaskUserState`. */
export interface TaskState {
  done?: TaskDone | null;
}

const title = z.string().trim().min(1).max(250);
const text = z.string().trim().max(2000).optional();
const score = z.number().int().min(-100).max(100);

export const TaskType = defineContentType({
  type: 'task',
  config: z.object({
    interval: CalendarIntervalInput,
    score,
    userStrategy: UserStrategyInput,
  }) as z.ZodType<TaskConfig>,
  state: z.object({
    done: z.object({ tid: z.string(), uid: z.string(), at: z.string() }).nullish(),
  }) as z.ZodType<TaskState>,
  create: z.object({
    title,
    text,
    interval: CalendarIntervalInput.default(CalendarInterval.Daily),
    score: score.default(1),
    userStrategy: UserStrategyInput.default(UserStrategy.Shared),
  }),
  update: z.object({
    title,
    text,
    interval: CalendarIntervalInput,
    score,
    userStrategy: UserStrategyInput,
  }),
  permissions: { create: CreateTaskPermission },
  feature: TasksFeature,
  build: ({ title, text, interval, score, userStrategy }) => ({
    title,
    text: text ?? null,
    config: { interval, score, userStrategy },
    state: {} as TaskState,
  }),
  applyUpdate: (current, { title, text, interval, score, userStrategy }) => ({
    title,
    text: text ?? null,
    config: { ...current.config, interval, score, userStrategy },
  }),
});

export type TaskModel = ModelOf<typeof TaskType>;

/** The viewer's own state of a task: when they closed it, if it's per user, and their timer. */
export interface TaskUserState {
  cid: string;
  /** Timing id of the period the viewer closed a per-user task for. */
  done: string | null;
  timer: Timer;
}

/** A day in the viewer's calendar; closing a task closes it for the period of its interval containing the day. */
export const TaskDateInput = z.object({ date: zDate });

export interface TaskDoneResult {
  /** Timing id of the period the task is closed for, `null` if open. */
  done: string | null;
  /** The workspace score afterwards. */
  score: number;
}

/** Sent to the viewer's sessions when their own state of a task changes, e.g. a timer in another tab. */
export interface TaskUserStateEvent extends UserLiveEvent {
  kind: 'tasks.userState';
  wid: string;
  state: TaskUserState;
}

/** The timing id the task is closed for, as the viewer sees it: shared, or from their own state. */
export function getTaskDone(task: TaskModel, userState?: TaskUserState | null): string | null {
  return task.config.userStrategy === UserStrategy.PerUser
    ? (userState?.done ?? null)
    : (task.state.done?.tid ?? null);
}
