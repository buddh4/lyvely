import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  contentProcedure,
  ContentWritePolicy,
  crudTransaction,
  publicProcedure,
  requireFeature,
  requireWorkspace,
  unwrapOrThrow,
  type ContentPolicyContext,
  type SessionUser,
} from '@lyvely/core/server';
import {
  hasRole,
  roleOfLevel,
  startTimer,
  stopTimer,
  UserStrategy,
  zDate,
  zId,
  type ContentTypeDefinition,
  type Timer,
} from '@lyvely/core/shared';
import {
  DataPointValueInput,
  type DataPoint,
  type SharedDataPointEvent,
  type TimerValue,
  type TimeSeriesConfig,
  type UserDataPointEvent,
} from '../shared';
import {
  findDataPoint,
  listDataPoints,
  upsertDataPoint,
  type DataPointChange,
} from './time-series.service';

export type TimeSeriesProcedureContext = ContentPolicyContext & { user: SessionUser };

export interface TimeSeriesProceduresOptions {
  /** Prefix of the live events, `<moduleId>.dataPoint`. */
  moduleId: string;
  /** Runs after a value changed, e.g. to update a score. */
  onChange?(context: TimeSeriesProcedureContext, change: DataPointChange): Promise<void>;
}

const DateInput = { date: zDate };
const ValueInput = { date: zDate, value: DataPointValueInput };

/**
 * Procedures of time series content: `dataPoints` lists the values around a day, `updateDataPoint` records one,
 * `startTimer` and `stopTimer` track time for timer values. Spread them into the module router next to
 * `contentCrud` and `calendarPlanProcedures`.
 */
export function timeSeriesProcedures(
  definition: ContentTypeDefinition,
  options: TimeSeriesProceduresOptions
) {
  /**
   * Members record values of per-user time series for themselves; shared values change for everyone, so they need
   * the right to edit the content.
   */
  async function assertCanRecord(context: TimeSeriesProcedureContext) {
    const shared =
      (context.content.config as TimeSeriesConfig).userStrategy === UserStrategy.Shared;
    const allowed = shared
      ? await context.platform.checkPolicy(ContentWritePolicy, context)
      : hasRole(context.role, 'member');
    if (!allowed) throw new ORPCError('FORBIDDEN');
  }

  function publish(context: TimeSeriesProcedureContext, dataPoint: DataPoint) {
    const kind = `${options.moduleId}.dataPoint`;
    if (dataPoint.uid) {
      context.platform.live.publishUserEvent<UserDataPointEvent>({
        kind,
        uid: dataPoint.uid,
        wid: context.workspace.id,
        dataPoint,
      });
    } else {
      context.platform.live.publishWorkspaceEvent<SharedDataPointEvent>({
        kind,
        wid: context.workspace.id,
        visibility: roleOfLevel(context.content.visibility),
        dataPoint,
      });
    }
  }

  async function record(
    context: TimeSeriesProcedureContext,
    date: string,
    value: z.infer<typeof DataPointValueInput> | TimerValue
  ) {
    await assertCanRecord(context);
    const { workspace, content, user } = context;
    const change = await crudTransaction(context.db, context.platform, async ({ tx }) => {
      const saved = unwrapOrThrow(
        await upsertDataPoint(tx, context.platform, {
          workspace,
          content,
          uid: user.id,
          date,
          value,
        }),
        {
          invalid_value: { code: 'BAD_REQUEST', message: 'Invalid value' },
          not_found: { code: 'NOT_FOUND', message: 'Content not found' },
          conflict: { code: 'CONFLICT', message: 'Content configuration changed; please retry' },
        }
      );
      await options.onChange?.({ ...context, db: tx, content: saved.content }, saved);
      return saved;
    });
    publish({ ...context, content: change.content }, change.dataPoint);
    return change.dataPoint;
  }

  async function changeTimer(
    context: TimeSeriesProcedureContext,
    date: string,
    change: (timer: Timer) => Timer
  ) {
    if ((context.content.config as TimeSeriesConfig).valueType !== 'timer') {
      throw new ORPCError('BAD_REQUEST', { message: 'Not a timer' });
    }
    const { workspace, content, user } = context;
    const current = await findDataPoint(context.db, { workspace, content, uid: user.id, date });
    const value =
      current?.valueType === 'timer'
        ? (current.value as TimerValue)
        : { ms: 0, timer: { spans: [] } };
    return record(context, date, { ms: value.ms, timer: change(value.timer) });
  }

  return {
    /** Shared values and the viewer's own in every period containing `date`. */
    dataPoints: publicProcedure
      .input(z.object({ wid: zId, ...DateInput }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(definition.feature))
      .handler(({ context, input }) =>
        listDataPoints(context.db, {
          workspace: context.workspace,
          role: context.role,
          type: definition.type,
          uid: context.user?.id ?? null,
          date: input.date,
        })
      ),

    /** Records the value of the period containing `date`; timers take the milliseconds to set. */
    updateDataPoint: contentProcedure(definition, 'read', ValueInput).handler(
      ({ context, input }) => {
        const { date, value } = input as {
          date: string;
          value: z.infer<typeof DataPointValueInput>;
        };
        return record(context, date, value);
      }
    ),

    startTimer: contentProcedure(definition, 'read', DateInput).handler(({ context, input }) =>
      changeTimer(context, (input as { date: string }).date, (timer) => startTimer(timer))
    ),

    stopTimer: contentProcedure(definition, 'read', DateInput).handler(({ context, input }) =>
      changeTimer(context, (input as { date: string }).date, (timer) => stopTimer(timer))
    ),
  };
}
