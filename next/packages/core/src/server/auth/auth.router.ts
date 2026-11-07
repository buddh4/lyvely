import { z } from 'zod';
import { unwrapOrThrow } from '../rpc/errors';
import { publicProcedure } from '../rpc/procedures';
import { authenticate, registerUser } from './auth.service';
import { clearSessionCookie, createSessionToken, setSessionCookie } from './session';

const credentialsInput = z.object({
  email: z.email().transform((email) => email.toLowerCase()),
  password: z.string().min(8).max(200),
});

const registrationInput = credentialsInput.extend({ displayName: z.string().trim().min(1).max(100) })

export const authRouter = {
  register: publicProcedure
    .input(registrationInput)
    .handler(async ({ context, input }) => {
      const user = unwrapOrThrow(await registerUser(context.db, input, context.platform.config.registrationMode), {
        email_taken: { code: 'CONFLICT', message: 'Email already registered' },
        registration_closed: { code: 'FORBIDDEN', message: 'Registration is closed' },
      });
      setSessionCookie(context, await createSessionToken(context, user.id));
      return user;
    }),

  login: publicProcedure.input(credentialsInput).handler(async ({ context, input }) => {
    const user = unwrapOrThrow(await authenticate(context.db, input.email, input.password), {
      invalid_credentials: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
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
