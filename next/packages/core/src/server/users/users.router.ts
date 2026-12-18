import { z } from 'zod';
import { USER_GLOBAL_ROLES, UsersManagePermission, zId } from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import { authedProcedure, requirePermission } from '../rpc/procedures';
import { changeUser, listUsers } from './users.service';

const userChangeErrors = {
  not_found: { code: 'NOT_FOUND', message: 'User not found' },
  self: { code: 'BAD_REQUEST', message: 'You can not change your own account here' },
  forbidden: { code: 'FORBIDDEN', message: 'You may not change this user' },
} as const;

/** Platform administration of users, for holders of `users.manage`. */
export const usersRouter = {
  list: authedProcedure
    .input(
      z.object({
        /** Part of an email or name. */
        query: z.string().trim().max(100).optional(),
        limit: z.number().int().min(1).max(100).default(50),
        offset: z.number().int().min(0).default(0),
      })
    )
    .use(requirePermission(UsersManagePermission))
    .handler(({ context, input }) => listUsers(context.db, input)),

  /** Changes the global role of another user, up to the actor's own role. */
  setRole: authedProcedure
    .input(z.object({ uid: zId, role: z.enum(USER_GLOBAL_ROLES) }))
    .use(requirePermission(UsersManagePermission))
    .handler(async ({ context, input }) => {
      const result = await changeUser(context.db, context.platform, context.user, input.uid, {
        role: input.role,
      });
      return unwrapOrThrow(result, userChangeErrors).user;
    }),

  /** Disables or re-enables another user's account. Disabled users can't sign in, and their sessions stop working. */
  setDisabled: authedProcedure
    .input(z.object({ uid: zId, disabled: z.boolean() }))
    .use(requirePermission(UsersManagePermission))
    .handler(async ({ context, input }) => {
      const result = await changeUser(context.db, context.platform, context.user, input.uid, {
        disabled: input.disabled,
      });
      const { user, revokedSessionIds } = unwrapOrThrow(result, userChangeErrors);
      context.platform.sessionConnections.revokeMany(revokedSessionIds);
      return user;
    }),
};
