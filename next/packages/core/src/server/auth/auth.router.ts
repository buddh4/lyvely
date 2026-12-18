import { ORPCError } from '@orpc/server';
import {
  LoginInput,
  RegistrationInput,
  ResendVerificationInput,
  ResetPasswordInput,
  SendPasswordResetInput,
  VerifyEmailInput,
} from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import { publicProcedure, type SessionContext } from '../rpc/procedures';
import {
  authenticate,
  registerUser,
  resendVerification,
  resetPassword,
  sendPasswordReset,
  verifyUserEmail,
} from './auth.service';
import {
  clearSessionCookie,
  revokeSession,
  setSessionCookie,
  type SessionOptions,
} from './session';

// These calls change cookies or can disconnect the calling socket before it receives a response.
const httpOnlyProcedure = publicProcedure.use(({ context, next }) => {
  if (!context.resHeaders) {
    throw new ORPCError('BAD_REQUEST', { message: 'This operation requires HTTP' });
  }
  return next();
});

function sessionOptions(context: SessionContext): SessionOptions {
  return {
    ttlSeconds: context.platform.config.auth.sessionTtlSeconds,
    previousSessionId: context.session?.id,
  };
}

/** Only close local streams after the transaction replacing the session has committed. */
function finishSignIn(context: SessionContext, token: string, revokedSessionIds: string[]) {
  context.platform.sessionConnections.revokeMany(revokedSessionIds);
  setSessionCookie(context, token);
}

export const authRouter = {
  register: httpOnlyProcedure.input(RegistrationInput).handler(async ({ context, input }) => {
    const result = await registerUser(context.db, context.platform, input, sessionOptions(context));
    const { user, otp, token, revokedSessionIds } = unwrapOrThrow(result, {
      email_taken: { code: 'CONFLICT', message: 'Email already registered' },
      registration_closed: { code: 'FORBIDDEN', message: 'Registration is closed' },
    });
    if (token) {
      finishSignIn(context, token, revokedSessionIds);
    }
    return { ...user, otp };
  }),

  /** Confirms the email of a new user and signs them in. */
  verifyEmail: httpOnlyProcedure.input(VerifyEmailInput).handler(async ({ context, input }) => {
    const result = await verifyUserEmail(
      context.db,
      context.platform,
      input.email,
      input.code,
      sessionOptions(context)
    );
    const { user, token, revokedSessionIds } = unwrapOrThrow(result, {
      invalid_code: { code: 'UNAUTHORIZED', message: 'Invalid or expired code' },
    });
    finishSignIn(context, token, revokedSessionIds);
    return user;
  }),

  resendVerification: publicProcedure
    .input(ResendVerificationInput)
    .handler(({ context, input }) => resendVerification(context.db, context.platform, input.email)),

  sendPasswordReset: publicProcedure
    .input(SendPasswordResetInput)
    .handler(({ context, input }) => sendPasswordReset(context.db, context.platform, input.email)),

  resetPassword: httpOnlyProcedure.input(ResetPasswordInput).handler(async ({ context, input }) => {
    const revokedSessionIds = unwrapOrThrow(
      await resetPassword(context.db, context.platform, input.token, input.password),
      {
        invalid_token: { code: 'BAD_REQUEST', message: 'Invalid or expired link' },
      }
    );
    context.platform.sessionConnections.revokeMany(revokedSessionIds);
    if (context.session && revokedSessionIds.includes(context.session.id)) {
      clearSessionCookie(context);
    }
  }),

  login: httpOnlyProcedure.input(LoginInput).handler(async ({ context, input }) => {
    const result = await authenticate(
      context.db,
      input.email,
      input.password,
      sessionOptions(context)
    );
    const { user, token, revokedSessionIds } = unwrapOrThrow(result, {
      invalid_credentials: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
      email_not_verified: { code: 'UNAUTHORIZED', message: 'Email is not verified' },
      account_disabled: { code: 'FORBIDDEN', message: 'Account is disabled' },
    });
    finishSignIn(context, token, revokedSessionIds);
    return user;
  }),

  /** Public, so clients can also clear a session that expired or belongs to a deleted user. */
  logout: httpOnlyProcedure.handler(async ({ context }) => {
    if (context.session) {
      await revokeSession(context.db, context.session.id);
      context.platform.sessionConnections.revoke(context.session.id);
    }
    clearSessionCookie(context);
  }),

  me: publicProcedure.handler(({ context }) => context.user),
};
