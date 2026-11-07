import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { createWorkspace } from '../workspaces/workspaces.service';
import type { SessionUser } from '../rpc/context';
import type { LyvelyPlatform } from '../platform/platform';
import { findUserByEmail, toSessionUser } from '../users/users.service';
import { users } from '../users/users.tables';
import { eq } from 'drizzle-orm';
import { consumeOtp, issueOtp, otpInfo, type OtpInfo } from './otp.service';
import { hashPassword, verifyPassword } from './password';

type RegisterFailure = 'email_taken' | 'registration_closed';

async function sendVerificationCode(platform: LyvelyPlatform, email: string, code: string) {
  const { appName } = platform.config;
  await platform.mail.send({
    to: email,
    subject: `Your ${appName} verification code`,
    text: `Your verification code is ${code}. It expires in 15 minutes.`,
  });
}

/**
 * Creates a user with a private default workspace. With `auth.verifyEmail`, it also mails a code and returns its
 * `otp`; the user can't sign in until the email is verified. A failed mail rolls the registration back.
 */
export async function registerUser(
  db: Db,
  platform: LyvelyPlatform,
  input: { email: string; password: string; displayName: string }
): Promise<Result<{ user: SessionUser; otp: OtpInfo | null }, RegisterFailure>> {
  if (platform.config.registrationMode !== 'public') return fail('registration_closed');
  const { verifyEmail } = platform.config.auth;
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    if (await findUserByEmail(tx, input.email)) return fail('email_taken');

    const [row] = await tx
      .insert(users)
      .values({
        email: input.email.toLowerCase(),
        displayName: input.displayName,
        passwordHash,
        emailVerifiedAt: verifyEmail ? null : new Date(),
      })
      .returning();
    if (!row) throw new Error('User insert returned no row');

    const user = toSessionUser(row);
    await createWorkspace(tx, user, { name: user.displayName, handle: `u-${user.id}`, type: 'user', visibility: 'member' });
    if (!verifyEmail) return ok({ user, otp: null });

    const { code, info } = await issueOtp(tx, user.id, 'verify-email');
    await sendVerificationCode(platform, user.email, code!);
    return ok({ user, otp: info });
  });
}

/** Confirms an email and returns its user. Unknown emails fail like wrong codes. */
export async function verifyUserEmail(
  db: Db,
  email: string,
  code: string
): Promise<Result<SessionUser, 'invalid_code'>> {
  const user = await findUserByEmail(db, email);
  if (!user || user.emailVerifiedAt) return fail('invalid_code');

  const result = await consumeOtp(db, user.id, 'verify-email', code);
  if (!result.ok) return result;
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
  return ok(toSessionUser(user));
}

/** Mails a new code. Answers the same for any email, so that it doesn't reveal who has an account. */
export async function resendVerification(db: Db, platform: LyvelyPlatform, email: string): Promise<OtpInfo> {
  const user = await findUserByEmail(db, email);
  if (!user || user.emailVerifiedAt) return otpInfo();

  const { code, info } = await issueOtp(db, user.id, 'verify-email');
  if (code) {
    await sendVerificationCode(platform, user.email, code);
  }
  return info;
}

type LoginFailure = 'invalid_credentials' | 'email_not_verified';

export async function authenticate(
  db: Db,
  email: string,
  password: string
): Promise<Result<SessionUser, LoginFailure>> {
  const user = await findUserByEmail(db, email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return fail('invalid_credentials');
  }
  if (!user.emailVerifiedAt) return fail('email_not_verified');
  return ok(toSessionUser(user));
}
