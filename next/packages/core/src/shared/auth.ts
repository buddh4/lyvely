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

const weekday = z.number().int().min(0).max(6);

/** Overrides of locale specific calendar rules, see v1's `ICalendarPreferences`. */
export const CalendarPreferencesInput = z.object({
  /** First day of the week, 0 is Sunday. */
  weekStart: weekday.optional(),
  /** Which week is the first of a year, e.g. 4 for the week of January 4th; 0 follows ISO 8601. */
  yearStart: weekday.optional(),
});
export type CalendarPreferences = z.infer<typeof CalendarPreferencesInput>;

export const LocaleInput = z
  .string()
  .regex(/^[a-z]{2}(-[a-z]{2})?$/i)
  .transform((value) => value.toLowerCase());
export const TimezoneInput = z
  .string()
  .refine((value) => Intl.supportedValuesOf('timeZone').includes(value) || value === 'UTC', {
    message: 'Unknown timezone',
  });

/** Input of `account.update`; omitted fields stay as they are. */
export const AccountUpdateInput = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullish(),
  locale: LocaleInput.optional(),
  timezone: TimezoneInput.optional(),
  calendar: CalendarPreferencesInput.optional(),
});

/** Input of `auth.register`. */
export const RegistrationInput = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(100),
  /** The browser's language and timezone, so that mails and dates fit from the start. */
  locale: LocaleInput.optional(),
  timezone: TimezoneInput.optional(),
  /** Token of a mailed invitation. It allows registering in `invite` mode and verifies the email. */
  inviteToken: z.string().max(200).optional(),
});
