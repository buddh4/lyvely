import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { getWorkspaceAccess } from '../workspaces/workspaces.service';
import {
  authedProcedure,
  publicProcedure,
  requireWorkspace,
  type SessionContext,
} from '../rpc/procedures';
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
  const session = context.platform.liveSync.findSession(
    sessionId,
    context.user?.id,
    context.session?.id
  );
  if (!session) throw new ORPCError('NOT_FOUND', { message: 'Live session not found' });
  return session;
}

// Both WebSocket and HTTP streams must stop before delivering further buffered messages.
async function* whileActive<T>(
  context: SessionContext,
  signal: AbortSignal | undefined,
  stream: (signal: AbortSignal) => AsyncIterable<T>
): AsyncGenerator<T> {
  const controller = new AbortController();
  const { session, socketSession } = context;
  const signals = [controller.signal];
  if (signal) {
    signals.push(signal);
  }
  let detach: (() => void) | undefined;
  if (session && socketSession?.id === session.id) {
    signals.push(socketSession.signal);
  } else if (session) {
    // HTTP event streams have no parent connection tracking their session.
    detach = await context.platform.sessionConnections.attach(context.db, session, () =>
      controller.abort()
    );
  }
  const active = AbortSignal.any(signals);
  try {
    if (active.aborted) return;
    for await (const event of stream(active)) {
      if (active.aborted) return;
      yield event;
    }
  } catch (error) {
    if (!active.aborted || error !== active.reason) throw error;
  } finally {
    controller.abort();
    detach?.();
  }
}

export const liveRouter = {
  /**
   * The entity sync stream of one client. Starts with `sync.ready`, whose `sessionId` `subscribe` and
   * `unsubscribe` take. Signed-in users are subscribed to their user (`$user`) and workspaces (`$workspaces`).
   */
  sync: publicProcedure.handler(async function* ({
    context,
    signal,
  }): AsyncGenerator<LiveSyncMessage> {
    yield* whileActive(context, signal, async function* (active) {
      const sync = context.platform.liveSync;
      const session = await sync.openSession({
        db: context.db,
        platform: context.platform,
        user: context.user,
        authSessionId: context.session?.id,
      });
      try {
        yield* session.messages(active);
      } finally {
        sync.closeSession(session);
      }
    });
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
    .handler(async function* ({
      context,
      input,
      signal,
    }): AsyncGenerator<LiveReadyEvent | WorkspaceLiveEvent> {
      yield* whileActive(context, signal, async function* (active): AsyncGenerator<
        LiveReadyEvent | WorkspaceLiveEvent
      > {
        const events = context.platform.live.subscribeWorkspace(input.wid, active);
        yield { kind: 'live.ready' };

        for await (const event of events) {
          const access = await getWorkspaceAccess(
            context.db,
            input.wid,
            context.user,
            context.platform.config.visitors
          );
          if (!access) return;
          if (!('visibility' in event) || canSee(access.role, event.visibility)) {
            yield event;
          }
        }
      });
    }),

  /** Streams events addressed to the signed-in user, e.g. notifications. */
  user: authedProcedure.handler(async function* ({
    context,
    signal,
  }): AsyncGenerator<LiveReadyEvent | UserLiveEvent> {
    yield* whileActive(context, signal, async function* (active): AsyncGenerator<
      LiveReadyEvent | UserLiveEvent
    > {
      const events = context.platform.live.subscribeUser(context.user.id, active);
      yield { kind: 'live.ready' };
      yield* events;
    });
  }),
};
