import { z } from 'zod';

const configSchema = z.object({
  appName: z.string().default('Lyvely'),
  /** Link to the documentation, shown in the help menu. */
  docUrl: z.string().default('https://lyvelyjs.com'),
  /**
   * Who may sign up: `public` lets anyone register, `none` disables registration.
   * v1's `invite` mode is accepted but not ported yet, so it behaves like `none`.
   */
  registrationMode: z.enum(['public', 'invite', 'none']).default('none'),
  auth: z.object({
    /** Secret for signing session tokens. */
    jwtSecret: z.string().min(16),
    cookieName: z.string().default('lyvely_session'),
    /** Set the `Secure` flag on the session cookie. Enable behind HTTPS. */
    cookieSecure: z.boolean().default(false),
    sessionTtlSeconds: z.number().int().positive().default(60 * 60 * 24 * 30),
  }),
  /** Origins allowed to open a WebSocket. Requests without an `Origin` header (non-browser clients) pass. */
  allowedOrigins: z.array(z.string()).default([]),
  /** Configuration per module id, validated against each module's `config` schema. */
  modules: z.record(z.string(), z.unknown()).default({}),
});

export type LyvelyConfig = z.input<typeof configSchema>;
export type ResolvedConfig = z.output<typeof configSchema>;

export function resolveConfig(config: LyvelyConfig): ResolvedConfig {
  const result = configSchema.safeParse(config);
  if (!result.success) throw new Error(`Invalid Lyvely configuration:\n${z.prettifyError(result.error)}`);
  return result.data;
}
