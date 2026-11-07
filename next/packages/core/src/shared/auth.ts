import { z } from 'zod';

const email = z.email().transform((value) => value.toLowerCase());

/** Input of `auth.login`. Password rules only apply to new passwords, so any non-empty value can be tried. */
export const LoginInput = z.object({ email, password: z.string().min(1).max(200) });

/** Input of `auth.verifyEmail`. */
export const VerifyEmailInput = z.object({ email, code: z.string().regex(/^\d{6}$/) });

/** Input of `auth.resendVerification`. */
export const ResendVerificationInput = z.object({ email });

/** Input of `auth.sendPasswordReset`. */
export const SendPasswordResetInput = z.object({ email });

const password = z.string().min(8).max(200);

/** Input of `auth.resetPassword`. */
export const ResetPasswordInput = z.object({ token: z.string().min(1).max(200), password });

/** Input of `auth.register`. */
export const RegistrationInput = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(100),
  /** Token of a mailed invitation. It allows registering in `invite` mode and verifies the email. */
  inviteToken: z.string().max(200).optional(),
});
