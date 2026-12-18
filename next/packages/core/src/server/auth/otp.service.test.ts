import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createTestDatabase } from '@/testing';
import { users } from '../users/users.tables';
import { consumeOtp, deleteExpiredOtps, issueOtp, OTP_MAX_ATTEMPTS } from './otp.service';
import { userOtps } from './otp.tables';

it('removes expired codes while preserving the resend cooldown for exhausted codes', async () => {
  const database = await createTestDatabase();
  const { db } = database;
  try {
    await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
    const [user] = await db
      .insert(users)
      .values({ email: 'otp@lyvely.test', displayName: 'OTP', passwordHash: '-' })
      .returning();
    const uid = user!.id;
    await issueOtp(db, uid, 'reset-password');
    await db
      .update(userOtps)
      .set({ expiresAt: new Date(0) })
      .where(eq(userOtps.purpose, 'reset-password'));

    const { info } = await issueOtp(db, uid, 'verify-email', () => '123456');
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) {
      await consumeOtp(db, uid, 'verify-email', '000000');
    }

    await deleteExpiredOtps(db);
    expect(await db.select().from(userOtps)).toMatchObject([
      { purpose: 'verify-email', attempts: OTP_MAX_ATTEMPTS },
    ]);
    expect(await issueOtp(db, uid, 'verify-email')).toEqual({ code: null, info });

    await db.update(userOtps).set({ expiresAt: new Date(0) });
    await deleteExpiredOtps(db);
    expect(await db.select().from(userOtps)).toHaveLength(0);
  } finally {
    await database.close();
  }
});
