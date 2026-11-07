import { z } from 'zod';

const email = z.email().transform((value) => value.toLowerCase());

/** Input of `auth.login`. Password rules only apply to new passwords, so any non-empty value can be tried. */
export const LoginInput = z.object({ email, password: z.string().min(1).max(200) });

/** Input of `auth.register`. */
export const RegistrationInput = z.object({
  email,
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(100),
});
