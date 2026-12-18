import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { defineLiveEntity, defineLiveScope } from '../live/live-entity';
import { users } from './users.tables';

export const usersLive = defineLiveEntity({
  table: users,
  partitionField: 'id',
  privateColumns: ['passwordHash'],
  toModel: ['id', 'email', 'displayName'],
  scopes: {
    /** The signed-in user. */
    me: defineLiveScope({
      params: z.object({}),
      async authorize({ user }) {
        if (!user) throw new ORPCError('UNAUTHORIZED');
        return user.id;
      },
      where: (_, uid) => eq(users.id, uid),
      matches: (values, _, uid) => values.id === uid,
      partition: (_, viewer) => viewer.user!.id,
    }),
  },
});
