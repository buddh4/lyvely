import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { AccountUpdateInput } from '@/shared';
import { AvatarInput, setAvatar } from '../avatars/avatars.service';
import { unwrapOrThrow } from '../rpc/errors';
import { authedProcedure } from '../rpc/procedures';
import { findAccount, updateAccount } from './users.service';

export const accountRouter = {
  /** The signed-in user's account, including language, timezone and settings. */
  get: authedProcedure.handler(async ({ context }) => {
    const account = await findAccount(context.db, context.user.id);
    if (!account) throw new ORPCError('UNAUTHORIZED');
    const { platform } = context;
    /** Ids of the global permissions the user has. */
    const globalPermissions = platform
      .listPermissions('global')
      .filter((permission) => platform.hasPermission(permission, account.role))
      .map((permission) => permission.id);
    return { ...account, globalPermissions };
  }),

  setAvatar: authedProcedure
    .input(z.object({ file: AvatarInput }))
    .handler(async ({ context, input }) =>
      unwrapOrThrow(
        await setAvatar(
          context.db,
          context.platform,
          { kind: 'user', id: context.user.id },
          input.file
        ),
        {
          invalid_image: {
            code: 'BAD_REQUEST',
            message: 'Only JPEG, PNG and WebP images are supported',
          },
        }
      )
    ),

  update: authedProcedure.input(AccountUpdateInput).handler(async ({ context, input }) => {
    const account = await updateAccount(context.db, context.platform, context.user.id, input);
    if (!account) throw new ORPCError('UNAUTHORIZED');
    return account;
  }),
};
