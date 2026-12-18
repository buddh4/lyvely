import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createTestDatabase } from '@/testing';
import { invitations } from '../invitations/invitations.tables';
import { users } from '../users/users.tables';

it('enforces lowercase user and invitation emails on direct database writes', async () => {
  const database = await createTestDatabase();
  const { db } = database;
  try {
    await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
    const account = { email: 'alice@lyvely.test', displayName: 'Alice', passwordHash: '-' };
    const [alice] = await db.insert(users).values(account).returning({ id: users.id });
    await expect(db.insert(users).values(account)).rejects.toMatchObject({
      cause: { code: '23505', constraint: 'users_email_idx' },
    });
    await expect(
      db.update(users).set({ email: 'Alice@lyvely.test' }).where(eq(users.id, alice!.id))
    ).rejects.toMatchObject({ cause: { code: '23514', constraint: 'users_email_lowercase' } });

    await expect(
      db.insert(invitations).values({
        invitedBy: alice!.id,
        email: 'Bob@lyvely.test',
        role: 'member',
        tokenHash: '-',
        expiresAt: new Date(Date.now() + 60_000),
      })
    ).rejects.toMatchObject({
      cause: { code: '23514', constraint: 'invitations_email_lowercase' },
    });
  } finally {
    await database.close();
  }
});
