import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { getWorkspaceAccess } from '../workspaces/workspaces.service';
import { authedProcedure, publicProcedure, requireWorkspace, type SessionContext } from '../rpc/procedures';
import {
  canSee,
  liveSubscribeSchema,
  zId,
  type LiveReadyEvent,
  type LiveSyncMessage,
  type UserLiveEvent,
  type WorkspaceLiveEvent,
} from '@/shared';

function findSession(context: SessionContext, sessionId: string) {
  const session = context.platform.liveSync.findSession(sessionId, context.user?.id);
  if (!session) throw new ORPCError('NOT_FOUND', { message: 'Live session not found' });
  return session;
}

export const liveRouter = {
  /**
   * The entity sync stream of one client. Starts with `sync.ready`, whose `sessionId` `subscribe` and
   * `unsubscribe` take. Signed-in users are subscribed to their user (`$user`) and workspaces (`$workspaces`).
   */
  sync: publicProcedure.handler(async function* ({ context, signal }): AsyncGenerator<LiveSyncMessage> {
    const sync = context.platform.liveSync;
    const session = await sync.openSession({ db: context.db, platform: context.platform, user: context.user });
    try {
      yield* session.messages(signal);
    } finally {
      sync.closeSession(session);
    }
  }),

  /** Adds or replaces a subscription of a sync session. Its snapshot, if requested, arrives on the stream. */
  subscribe: publicProcedure.input(liveSubscribeSchema).handler(async ({ context, input }) => {
    const { sessionId, ...options } = input;
    await context.platform.liveSync.subscribe(findSession(context, sessionId), options);
  }),

  unsubscribe: publicProcedure
    .input(z.object({ sessionId: z.uuid(), key: z.string() }))
    .handler(async ({ context, input }) => {
      await context.platform.liveSync.unsubscribe(findSession(context, input.sessionId), input.key);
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
        const access = await getWorkspaceAccess(context.db, input.wid, context.user, context.platform.config.visitors);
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
