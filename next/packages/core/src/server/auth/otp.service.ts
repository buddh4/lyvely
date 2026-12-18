import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq, lte, sql } from 'drizzle-orm';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { userOtps } from './otp.tables';

export const OTP_MAX_ATTEMPTS = 4;
const OTP_TTL_MS = 15 * 60 * 1000;
/** A code younger than this is kept instead of replaced, which limits the mails a client can trigger. */
const OTP_RESEND_MS = 30 * 1000;

export type OtpPurpose = 'verify-email' | 'reset-password';

/** What clients need to show a code's state, in the shape of v1's `OtpInfo`. */
export interface OtpInfo {
  issuedAt: Date;
  /** Milliseconds. */
  expiresIn: number;
  maxAttempts: number;
}

export function otpInfo(issuedAt = new Date()): OtpInfo {
  return { issuedAt, expiresIn: OTP_TTL_MS, maxAttempts: OTP_MAX_ATTEMPTS };
}

function hashCode(uid: string, code: string) {
  return createHash('sha256').update(`${uid}:${code}`).digest();
}

function createNumericCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Creates a code, or returns `code: null` if one was issued moments ago. */
export async function issueOtp(
  db: Db,
  uid: string,
  purpose: OtpPurpose,
  createCode = createNumericCode
) {
  const [current] = await db
    .select()
    .from(userOtps)
    .where(and(eq(userOtps.uid, uid), eq(userOtps.purpose, purpose)))
    .limit(1);
  if (current && Date.now() - current.issuedAt.getTime() < OTP_RESEND_MS) {
    return { code: null, info: otpInfo(current.issuedAt) };
  }

  const issuedAt = new Date();
  const code = createCode();
  const values = {
    codeHash: hashCode(uid, code).toString('hex'),
    attempts: 0,
    issuedAt,
    expiresAt: new Date(issuedAt.getTime() + OTP_TTL_MS),
  };
  await db
    .insert(userOtps)
    .values({ uid, purpose, ...values })
    .onConflictDoUpdate({ target: [userOtps.uid, userOtps.purpose], set: values });
  return { code, info: otpInfo(issuedAt) };
}

/** Checks a code, which is used up by a match or by too many attempts. */
export async function consumeOtp(
  db: Db,
  uid: string,
  purpose: OtpPurpose,
  code: string
): Promise<Result<void, 'invalid_code'>> {
  const where = and(eq(userOtps.uid, uid), eq(userOtps.purpose, purpose));
  // Counting first means parallel guesses can't exceed the limit.
  const [otp] = await db
    .update(userOtps)
    .set({ attempts: sql`${userOtps.attempts} + 1` })
    .where(where)
    .returning();
  if (!otp || otp.attempts > OTP_MAX_ATTEMPTS || otp.expiresAt < new Date()) {
    return fail('invalid_code');
  }
  if (!timingSafeEqual(Buffer.from(otp.codeHash, 'hex'), hashCode(uid, code))) {
    return fail('invalid_code');
  }

  await db.delete(userOtps).where(where);
  return ok(undefined);
}

export async function deleteExpiredOtps(db: Db) {
  // Exhausted codes still enforce the resend cooldown through issuedAt.
  await db.delete(userOtps).where(lte(userOtps.expiresAt, sql`now()`));
}
