import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { createTestDatabase } from '@/testing';
import { users } from '../users/users.tables';
import { createSession } from './session';
import { sessions } from './sessions.tables';

it('trims an over-limit account on sign-in without counting expired sessions awaiting cleanup', async () => {
  const database = await createTestDatabase();
  const { db } = database;
  try {
    await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
    const [user] = await db
      .insert(users)
      .values({ email: 'cap@lyvely.test', displayName: 'Cap', passwordHash: '-' })
      .returning();
    const uid = user!.id;
    const now = Date.now();
    const rows = await db
      .insert(sessions)
      .values(
        Array.from({ length: 24 }, (_, i) => ({
          uid,
          tokenHash: String(i),
          createdAt: new Date(now - (24 - i) * 1000),
          // The newest row has expired. Counting it would evict one extra active session.
          expiresAt: new Date(i === 23 ? now - 100 : now + 60_000),
        }))
      )
      .returning();

    const { revokedSessionIds } = await db.transaction((tx) =>
      createSession(tx, uid, { ttlSeconds: 60 })
    );
    const oldest = rows.filter((row) => Number(row.tokenHash) < 4);
    expect(revokedSessionIds.sort()).toEqual(oldest.map(({ id }) => id).sort());
    expect(await db.select().from(sessions)).toHaveLength(21);
  } finally {
    await database.close();
  }
});
