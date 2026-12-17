import {
  LoginInput,
  RegistrationInput,
  ResendVerificationInput,
  ResetPasswordInput,
  SendPasswordResetInput,
  VerifyEmailInput,
} from '@/shared';
import { unwrapOrThrow } from '../rpc/errors';
import { publicProcedure } from '../rpc/procedures';
import {
  authenticate,
  registerUser,
  resendVerification,
  resetPassword,
  sendPasswordReset,
  verifyUserEmail,
} from './auth.service';
import { clearSessionCookie, createSessionToken, setSessionCookie } from './session';

export const authRouter = {
  register: publicProcedure
    .input(RegistrationInput)
    .handler(async ({ context, input }) => {
      const { user, otp } = unwrapOrThrow(await registerUser(context.db, context.platform, input), {
        email_taken: { code: 'CONFLICT', message: 'Email already registered' },
        registration_closed: { code: 'FORBIDDEN', message: 'Registration is closed' },
      });
      if (!otp) {
        setSessionCookie(context, await createSessionToken(context, user.id));
      }
      return { ...user, otp };
    }),

  /** Confirms the email of a new user and signs them in. */
  verifyEmail: publicProcedure.input(VerifyEmailInput).handler(async ({ context, input }) => {
    const user = unwrapOrThrow(await verifyUserEmail(context.db, input.email, input.code), {
      invalid_code: { code: 'UNAUTHORIZED', message: 'Invalid or expired code' },
    });
    setSessionCookie(context, await createSessionToken(context, user.id));
    return user;
  }),

  resendVerification: publicProcedure
    .input(ResendVerificationInput)
    .handler(({ context, input }) => resendVerification(context.db, context.platform, input.email)),

  sendPasswordReset: publicProcedure
    .input(SendPasswordResetInput)
    .handler(({ context, input }) => sendPasswordReset(context.db, context.platform, input.email)),

  resetPassword: publicProcedure.input(ResetPasswordInput).handler(async ({ context, input }) => {
    unwrapOrThrow(await resetPassword(context.db, input.token, input.password), {
      invalid_token: { code: 'BAD_REQUEST', message: 'Invalid or expired link' },
    });
  }),

  login: publicProcedure.input(LoginInput).handler(async ({ context, input }) => {
    const user = unwrapOrThrow(await authenticate(context.db, input.email, input.password), {
      invalid_credentials: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
      email_not_verified: { code: 'UNAUTHORIZED', message: 'Email is not verified' },
      account_disabled: { code: 'FORBIDDEN', message: 'Account is disabled' },
    });
    setSessionCookie(context, await createSessionToken(context, user.id));
    return user;
  }),

  /** Public, so clients can also clear a session that expired or belongs to a deleted user. */
  logout: publicProcedure.handler(({ context }) =>
    clearSessionCookie(context)
  ),

  me: publicProcedure.handler(({ context }) => context.user),
};
