import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import { createWorkspace } from '../workspaces/workspaces.service';
import { createSystemMessage } from '../system-messages/system-messages.service';
import type { SessionUser } from '../rpc/context';
import type { LyvelyPlatform } from '../platform/platform';
import { acceptInvitation, findInvitationByToken } from '../invitations/invitations.service';
import { findUserByEmail, toSessionUser } from '../users/users.service';
import { users } from '../users/users.tables';
import { randomBytes } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { consumeOtp, issueOtp, otpInfo, type OtpInfo } from './otp.service';
import { hashPassword, verifyPassword } from './password';
import { createSession, revokeUserSessions, type SessionOptions } from './session';

type SignIn = { user: SessionUser; token: string; revokedSessionIds: string[] };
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
  input: {
    email: string;
    password: string;
    displayName: string;
    inviteToken?: string;
    locale?: string;
    timezone?: string;
  },
  session: SessionOptions
): Promise<
  Result<
    { user: SessionUser; otp: OtpInfo | null; token: string | null; revokedSessionIds: string[] },
    RegisterFailure
  >
> {
  const { registrationMode } = platform.config;
  const found = input.inviteToken ? await findInvitationByToken(db, input.inviteToken) : undefined;
  // An invitation only counts for the email it was sent to.
  const invitation = found?.email === input.email.toLowerCase() ? found : undefined;
  if (registrationMode === 'none' || (registrationMode === 'invite' && !invitation)) {
    return fail('registration_closed');
  }
  const verifyEmail = platform.config.auth.verifyEmail && !invitation;
  const passwordHash = await hashPassword(input.password);

  return crudTransaction(db, platform, async ({ tx, crud }) => {
    if (await findUserByEmail(tx, input.email)) return fail('email_taken');

    const email = input.email.toLowerCase();
    const row = await crud.insert(users, {
      email,
      role: isConfiguredAdmin(platform, email) ? 'admin' : 'user',
      displayName: input.displayName,
      passwordHash,
      emailVerifiedAt: verifyEmail ? null : new Date(),
      locale: input.locale ?? null,
      timezone: input.timezone ?? null,
    });

    const user = toSessionUser(row);
    const workspace = await createWorkspace(tx, platform, user, {
      name: user.displayName,
      handle: `u-${user.id}`,
      type: 'user',
      visibility: 'member',
    });
    await createSystemMessage(tx, {
      workspace,
      uid: user.id,
      text: 'workspaces.intro.private_first',
    });
    if (verifyEmail) {
      const { code, info } = await issueOtp(tx, user.id, 'verify-email');
      await sendVerificationCode(platform, user.email, code!);
      return ok({ user, otp: info, token: null, revokedSessionIds: [] });
    }
    if (invitation) {
      await acceptInvitation(tx, platform, invitation, user.id);
    }
    const issued = await createSession(tx, user.id, session);
    return ok({ user, otp: null, ...issued });
  });
}

/** Confirms an email and returns its user. Unknown emails fail like wrong codes. */
export async function verifyUserEmail(
  db: Db,
  platform: LyvelyPlatform,
  email: string,
  code: string,
  session: SessionOptions
): Promise<Result<SignIn, 'invalid_code'>> {
  const user = await findUserByEmail(db, email);
  if (!user || user.emailVerifiedAt) return fail('invalid_code');

  return crudTransaction(db, platform, async ({ tx, crud }) => {
    const result = await consumeOtp(tx, user.id, 'verify-email', code);
    if (!result.ok) return result;
    const verified = await crud.update(
      users,
      user.id,
      { emailVerifiedAt: new Date() },
      { where: and(isNull(users.emailVerifiedAt), isNull(users.disabledAt)) }
    );
    if (!verified) return fail('invalid_code');
    const issued = await createSession(tx, user.id, session);
    return ok({ user: toSessionUser(verified), ...issued });
  });
}

/** Mails a new code. Answers the same for any email, so that it doesn't reveal who has an account. */
export async function resendVerification(
  db: Db,
  platform: LyvelyPlatform,
  email: string
): Promise<OtpInfo> {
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
export async function sendPasswordReset(
  db: Db,
  platform: LyvelyPlatform,
  email: string
): Promise<void> {
  const { appName, appUrl } = platform.config;
  if (!appUrl) throw new Error('Set LYVELY_APP_URL or appUrl to reset passwords');
  const user = await findUserByEmail(db, email);
  if (!user || user.disabledAt) return;

  const { code } = await issueOtp(db, user.id, 'reset-password', () =>
    randomBytes(32).toString('hex')
  );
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
  platform: LyvelyPlatform,
  token: string,
  password: string
): Promise<Result<string[], 'invalid_token'>> {
  const [uid = '', code = ''] = token.split('.');
  if (!z.uuid().safeParse(uid).success) return fail('invalid_token');

  return crudTransaction(db, platform, async ({ tx, crud }) => {
    const result = await consumeOtp(tx, uid, 'reset-password', code);
    if (!result.ok) return fail('invalid_token');
    const updated = await crud.update(
      users,
      uid,
      {
        passwordHash: await hashPassword(password),
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
      },
      { where: isNull(users.disabledAt) }
    );
    // Keep the link consumed even if the account was disabled after it was issued.
    if (!updated) return fail('invalid_token');
    return ok(await revokeUserSessions(tx, uid));
  });
}

type LoginFailure = 'invalid_credentials' | 'email_not_verified' | 'account_disabled';

export async function authenticate(
  db: Db,
  email: string,
  password: string,
  session: SessionOptions
): Promise<Result<SignIn, LoginFailure>> {
  const user = await findUserByEmail(db, email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return fail('invalid_credentials');
  }
  // Verify the expensive hash outside the lock. Serialize issuance with password changes and disablement.
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for('update');
    if (!current || current.passwordHash !== user.passwordHash) return fail('invalid_credentials');
    if (current.disabledAt) return fail('account_disabled');
    if (!current.emailVerifiedAt) return fail('email_not_verified');
    const issued = await createSession(tx, current.id, session);
    return ok({ user: toSessionUser(current), ...issued });
  });
}
