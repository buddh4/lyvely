import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { createWorkspace } from '../workspaces/workspaces.service';
import { createSystemMessage } from '../system-messages/system-messages.service';
import type { SessionUser } from '../rpc/context';
import type { LyvelyPlatform } from '../platform/platform';
import { acceptInvitation, findInvitationByToken } from '../invitations/invitations.service';
import { findUserByEmail, toSessionUser } from '../users/users.service';
import { users } from '../users/users.tables';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { consumeOtp, issueOtp, otpInfo, type OtpInfo } from './otp.service';
import { hashPassword, verifyPassword } from './password';

type RegisterFailure = 'email_taken' | 'registration_closed';

function isConfiguredAdmin(platform: LyvelyPlatform, email: string) {
  return platform.config.admins.some((admin) => admin.toLowerCase() === email);
}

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
  input: { email: string; password: string; displayName: string; inviteToken?: string; locale?: string; timezone?: string }
): Promise<Result<{ user: SessionUser; otp: OtpInfo | null }, RegisterFailure>> {
  const { registrationMode } = platform.config;
  const found = input.inviteToken ? await findInvitationByToken(db, input.inviteToken) : undefined;
  // An invitation only counts for the email it was sent to.
  const invitation = found?.email === input.email.toLowerCase() ? found : undefined;
  if (registrationMode === 'none' || (registrationMode === 'invite' && !invitation)) return fail('registration_closed');
  const verifyEmail = platform.config.auth.verifyEmail && !invitation;
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    if (await findUserByEmail(tx, input.email)) return fail('email_taken');

    const email = input.email.toLowerCase();
    const [row] = await tx
      .insert(users)
      .values({
        email,
        role: isConfiguredAdmin(platform, email) ? 'admin' : 'user',
        displayName: input.displayName,
        passwordHash,
        emailVerifiedAt: verifyEmail ? null : new Date(),
        locale: input.locale ?? null,
        timezone: input.timezone ?? null,
      })
      .returning();
    if (!row) throw new Error('User insert returned no row');

    const user = toSessionUser(row);
    const workspace = await createWorkspace(tx, user, {
      name: user.displayName,
      handle: `u-${user.id}`,
      type: 'user',
      visibility: 'member',
    });
    await createSystemMessage(tx, { workspace, uid: user.id, text: 'workspaces.intro.private_first' });
    if (invitation) {
      await acceptInvitation(tx, invitation, user.id);
    }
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
  if (!user || user.emailVerifiedAt || user.disabledAt) return otpInfo();

  const { code, info } = await issueOtp(db, user.id, 'verify-email');
  if (code) {
    await sendVerificationCode(platform, user.email, code);
  }
  return info;
}

/**
 * Mails a link to reset the password. Answers the same for any email, so that it doesn't reveal who has an account;
 * for the same reason a failed mail is only logged.
 */
export async function sendPasswordReset(db: Db, platform: LyvelyPlatform, email: string): Promise<void> {
  const { appName, appUrl } = platform.config;
  if (!appUrl) throw new Error('Set LYVELY_APP_URL or appUrl to reset passwords');
  const user = await findUserByEmail(db, email);
  if (!user || user.disabledAt) return;

  const { code } = await issueOtp(db, user.id, 'reset-password', () => randomBytes(32).toString('hex'));
  if (!code) return;
  const link = new URL('/reset-password', appUrl);
  link.searchParams.set('t', `${user.id}.${code}`);
  await platform.mail
    .send({
      to: user.email,
      subject: `Reset your ${appName} password`,
      text: `Open this link to choose a new password. It expires in 15 minutes.\n\n${link}`,
    })
    .catch((error) => platform.log.error({ err: error }, 'Password reset mail failed'));
}

/** Sets a new password. Receiving the link also proves the user owns the email. */
export async function resetPassword(
  db: Db,
  token: string,
  password: string
): Promise<Result<void, 'invalid_token'>> {
  const [uid = '', code = ''] = token.split('.');
  if (!z.uuid().safeParse(uid).success) return fail('invalid_token');

  const result = await consumeOtp(db, uid, 'reset-password', code);
  if (!result.ok) return fail('invalid_token');

  const [user] = await db.select().from(users).where(eq(users.id, uid)).limit(1);
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), emailVerifiedAt: user?.emailVerifiedAt ?? new Date() })
    .where(eq(users.id, uid));
  return ok(undefined);
}

type LoginFailure = 'invalid_credentials' | 'email_not_verified' | 'account_disabled';

export async function authenticate(
  db: Db,
  email: string,
  password: string
): Promise<Result<SessionUser, LoginFailure>> {
  const user = await findUserByEmail(db, email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return fail('invalid_credentials');
  }
  if (user.disabledAt) return fail('account_disabled');
  if (!user.emailVerifiedAt) return fail('email_not_verified');
  return ok(toSessionUser(user));
}
