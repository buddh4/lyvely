import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { LiveEntityOf, LiveScopeOf } from '../live/live-entity';
import { users, type UserRow } from './users.tables';

export const usersLive = {
  name: 'users',
  table: users,
  partitionField: 'id',
  privateColumns: ['passwordHash'],
  toModel: (row) => ({ id: row.id, email: row.email, displayName: row.displayName }),
  scopes: {
    /** The signed-in user. */
    me: {
      params: z.object({}),
      async authorize({ user }) {
        if (!user) throw new ORPCError('UNAUTHORIZED');
        return user.id;
      },
      where: (_, uid) => eq(users.id, uid),
      matches: (values, _, uid) => values.id === uid,
      partition: (_, viewer) => viewer.user!.id,
    } satisfies LiveScopeOf<'users', 'me', UserRow, string>,
  },
} satisfies LiveEntityOf<'users', UserRow>;
