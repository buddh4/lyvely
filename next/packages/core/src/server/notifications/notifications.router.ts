import { z } from 'zod';
import { zId } from '@/shared';
import { authedProcedure } from '../rpc/procedures';
import { listNotifications, markNotificationSeen } from './notifications.service';

export const notificationsRouter = {
  /** The signed-in user's notifications, newest first. */
  list: authedProcedure
    .input(
      z.object({
        before: zId.optional(),
        after: zId.optional(),
        limit: z.number().int().min(1).max(50).default(15),
      })
    )
    .handler(({ context, input }) => listNotifications(context.db, context.user.id, input)),

  markSeen: authedProcedure
    .input(z.object({ id: zId }))
    .handler(({ context, input }) =>
      markNotificationSeen(context.db, context.platform.live, context.user.id, input.id)
    ),
};
