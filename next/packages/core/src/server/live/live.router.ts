import { getProfileAccess } from '../profiles/profiles.service';
import { z } from 'zod';
import { authedProcedure, publicProcedure, requireProfile } from '../rpc/procedures';
import { canSee, zId, type LiveReadyEvent, type ProfileLiveEvent, type UserLiveEvent } from '@/shared';

export const liveRouter = {
  /**
   * Streams live events of a profile, filtered by the subscriber's role.
   * Meant for the WebSocket link; over HTTP it falls back to server-sent events.
   */
  profile: publicProcedure
    .input(z.object({ pid: zId }))
    .use(requireProfile(), (input) => input.pid)
    .handler(async function* ({ context, input, signal }): AsyncGenerator<LiveReadyEvent | ProfileLiveEvent> {
      const events = context.platform.live.subscribeProfile(input.pid, signal);
      yield { kind: 'live.ready' };

      for await (const event of events) {
        const access = await getProfileAccess(context.db, input.pid, context.user);
        if (!access) return;
        if (!('visibility' in event) || canSee(access.role, event.visibility)) yield event;
      }
    }),

  /** Streams events addressed to the signed-in user, e.g. notifications. */
  user: authedProcedure.handler(async function* ({ context, signal }): AsyncGenerator<LiveReadyEvent | UserLiveEvent> {
    const events = context.platform.live.subscribeUser(context.user.id, signal);
    yield { kind: 'live.ready' };
    yield* events;
  }),
};
