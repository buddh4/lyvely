import { ORPCError } from '@orpc/server';
import { AccountUpdateInput } from '@/shared';
import { authedProcedure } from '../rpc/procedures';
import { findAccount, updateAccount } from './users.service';

export const accountRouter = {
  /** The signed-in user's account, including language, timezone and settings. */
  get: authedProcedure.handler(async ({ context }) => {
    const account = await findAccount(context.db, context.user.id);
    if (!account) throw new ORPCError('UNAUTHORIZED');
    return account;
  }),

  update: authedProcedure.input(AccountUpdateInput).handler(async ({ context, input }) => {
    const account = await updateAccount(context.db, context.user.id, input);
    if (!account) throw new ORPCError('UNAUTHORIZED');
    return account;
  }),
};
