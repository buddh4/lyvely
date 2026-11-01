import { getWorkspaceAccess } from '../workspaces/workspaces.service';
import { loadEntitySnapshot } from './entity-query';
import { entitySubscriptionSchema, type EntitySnapshot } from '@/shared';
import { z } from 'zod';
import { authedProcedure, publicProcedure, requireWorkspace } from '../rpc/procedures';
import { canSee, zId, type LiveReadyEvent, type WorkspaceLiveEvent, type UserLiveEvent } from '@/shared';

export const liveRouter = {
  /** Snapshots replace query membership, including entities that leave a filter or lose visibility. */
  entities: publicProcedure.input(entitySubscriptionSchema)
    .use(requireWorkspace(), (input) => input.wid)
    .handler(async function* ({ context, input, signal }): AsyncGenerator<EntitySnapshot> {
      const events = context.platform.live.subscribeEntities(input.table, input.wid, signal);
      const snapshot = async (): Promise<EntitySnapshot> => {
        const revision = context.platform.live.entityRevision;
        return { kind: 'entities.snapshot', table: input.table, wid: input.wid,
          source: context.platform.live.entitySource, revision,
          entities: await loadEntitySnapshot(context, input) };
      };
      try {
        const initial = await snapshot();
        let previous = JSON.stringify(initial.entities);
        yield initial;
        for await (const event of events) {
          const next = await snapshot();
          const serialized = JSON.stringify(next.entities);
          // Unrelated writes in the same table/workspace do not need to update this query's consumers.
          if (event.resync || serialized !== previous) {
            previous = serialized;
            yield next;
          }
        }
      } finally {
        await events.return?.();
      }
    }),

  /**
   * Streams live events of a workspace, filtered by the subscriber's role.
   * Meant for the WebSocket link; over HTTP it falls back to server-sent events.
   */
  workspace: publicProcedure
    .input(z.object({ wid: zId }))
    .use(requireWorkspace(), (input) => input.wid)
    .handler(async function* ({ context, input, signal }): AsyncGenerator<LiveReadyEvent | WorkspaceLiveEvent> {
      const events = context.platform.live.subscribeWorkspace(input.wid, signal);
      yield { kind: 'live.ready' };

      for await (const event of events) {
        const access = await getWorkspaceAccess(context.db, input.wid, context.user);
        if (!access) return;
        if (!('visibility' in event) || canSee(access.role, event.visibility)) {
          yield event;
        }
      }
    }),

  /** Streams events addressed to the signed-in user, e.g. notifications. */
  user: authedProcedure.handler(async function* ({ context, signal }): AsyncGenerator<LiveReadyEvent | UserLiveEvent> {
    const events = context.platform.live.subscribeUser(context.user.id, signal);
    yield { kind: 'live.ready' };
    yield* events;
  }),
};
