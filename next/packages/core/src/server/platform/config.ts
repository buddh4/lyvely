import { isArray, mergeWith } from 'lodash-es';
import { z } from 'zod';

/** Feature ids; `^` in the list of a workspace type also includes the list of `default`. */
const featureIds = z.array(z.string()).optional();

const workspaceFeatureConfig = z.object({
  /** Enabled in workspaces that did not switch them. */
  enabled: featureIds,
  /** Disabled in workspaces that did not switch them. */
  disabled: featureIds,
  /** Workspaces may switch these, even if their definition is not installable. */
  installable: featureIds,
  /** Workspaces may not switch these, so their state comes from the configuration or their default. */
  nonInstallable: featureIds,
});

export type WorkspaceFeatureConfig = z.output<typeof workspaceFeatureConfig>;

/** Allows only resources of the server itself. Styles may be inline, as components set them. */
export const DEFAULT_CONTENT_SECURITY_POLICY: Record<string, string[]> = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'blob:'],
  fontSrc: ["'self'", 'data:'],
  connectSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
};

const configSchema = z.object({
  appName: z.string().default('Lyvely'),
  /** Public URL of the web app, for links in mails. */
  appUrl: z.url().optional(),
  /** Link to the documentation, shown in the help menu. */
  docUrl: z.string().default('https://lyvelyjs.com'),
  /**
   * Who may sign up: `public` lets anyone register, `invite` only people with an invitation, and `none` nobody.
   */
  registrationMode: z.enum(['public', 'invite', 'none']).default('none'),
  auth: z
    .object({
      /** Secret for signing purpose-specific tokens. */
      jwtSecret: z.string({ error: 'Set LYVELY_JWT_SECRET or auth.jwtSecret' }).min(16),
      cookieName: z.string().default('lyvely_session'),
      /** Set the `Secure` flag on the session cookie. Enable behind HTTPS. */
      cookieSecure: z.boolean().default(false),
      /** `SameSite` of the session cookie. A web app on another site needs `none`, which requires `cookieSecure`. */
      cookieSameSite: z.enum(['lax', 'strict', 'none']).default('lax'),
      /** Whether new users confirm their email with a mailed code before they can sign in. */
      verifyEmail: z.boolean().default(true),
      sessionTtlSeconds: z
        .number()
        .int()
        .positive()
        .default(60 * 60 * 24 * 30),
    })
    .refine((auth) => auth.cookieSameSite !== 'none' || auth.cookieSecure, {
      path: ['cookieSameSite'],
      message: 'none requires cookieSecure',
    }),
  /**
   * Whether people who are not signed in may open workspaces whose visibility is `visitor`. With `handles`, only
   * the workspaces with these handles.
   */
  visitors: z
    .object({
      enabled: z.boolean().default(false),
      handles: z.array(z.string()).optional(),
    })
    .prefault({}),
  /** Origins allowed to open a WebSocket. Requests without an `Origin` header (non-browser clients) pass. */
  allowedOrigins: z.array(z.string()).default([]),
  /** Lets a web app on another origin call the API. Without it, the web app has to share the origin of the server. */
  cors: z
    .object({
      /** Exact origins allowed to call `/rpc`, e.g. `https://app.example.com`. They may also open a WebSocket. */
      origin: z.array(z.url()).min(1),
      /** Whether browsers may send the session cookie. */
      credentials: z.boolean().default(true),
      /** Allowed request headers, in addition to the ones the Lyvely client sends. */
      allowedHeaders: z.array(z.string()).default([]),
      /** Response headers readable by the web app. */
      exposedHeaders: z.array(z.string()).default([]),
    })
    .optional(),
  /** Emails of users who get the global role `admin` on registration and whenever the server starts. */
  admins: z.array(z.email()).default([]),
  /** Address for support and inquiries, shown in the web app. */
  contactMail: z.email().optional(),
  http: z
    .object({
      /**
       * Whether to read the client IP from `X-Forwarded-For`, which a reverse proxy sets. `true` trusts the whole
       * header, a number that many proxies in front of the server. Only enable it behind a proxy: clients can send it.
       */
      trustProxy: z.union([z.boolean(), z.number().int().min(0)]).default(false),
      /** Compresses responses with gzip or deflate. Disable it if a proxy compresses them. */
      compression: z.boolean().default(true),
      /** `Strict-Transport-Security` header. Browsers only accept it over HTTPS; a `maxAge` of 0 leaves it out. */
      hsts: z
        .object({
          maxAge: z.number().int().min(0).default(0),
          includeSubDomains: z.boolean().default(false),
          preload: z.boolean().default(false),
        })
        .prefault({}),
      /**
       * Content Security Policy of all responses, by camel-cased directive, e.g. `scriptSrc`. `false` leaves the
       * header out. Extend it if the web app loads scripts, styles or images from other origins.
       */
      contentSecurityPolicy: z
        .union([z.literal(false), z.record(z.string(), z.array(z.string()))])
        .default(() => ({ ...DEFAULT_CONTENT_SECURITY_POLICY })),
      /** Serves HTTPS with this certificate and key, both paths to PEM files. Without it, the server speaks HTTP. */
      tls: z.object({ cert: z.string(), key: z.string() }).optional(),
    })
    .prefault({}),
  log: z
    .object({
      level: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
      /** Human-readable output instead of JSON lines. */
      pretty: z.boolean().default(false),
    })
    .prefault({}),
  mail: z
    .object({
      /** Sender of all mails. */
      from: z.string().default('Lyvely <noreply@localhost>'),
      /** SMTP connection URL, or `console` to print mails. Sending fails without it. */
      url: z.string().optional(),
    })
    .prefault({}),
  storage: z
    .object({
      /** Folder for uploaded files such as avatars. */
      dir: z.string().default('.data/files'),
    })
    .prefault({}),
  /** Changes the defaults of features, see `FeatureType`. */
  features: z
    .object({
      global: z.object({ enabled: featureIds, disabled: featureIds }).prefault({}),
      /** Per workspace type; `user` and `group` replace the lists of `default` they set. */
      workspaces: z
        .object({
          default: workspaceFeatureConfig.prefault({}),
          user: workspaceFeatureConfig.prefault({}),
          organization: workspaceFeatureConfig.prefault({}),
          group: workspaceFeatureConfig.prefault({}),
        })
        .prefault({}),
    })
    .prefault({}),
  /**
   * Changes the role a permission of any type is granted to, by permission id. Workspace settings still override it
   * for workspace and content permissions.
   */
  permissions: z.record(z.string(), z.string()).default({}),
  /** Configuration per module id, validated against each module's `config` schema. */
  modules: z.record(z.string(), z.unknown()).default({}),
});

type ConfigInput = z.input<typeof configSchema>;

export type LyvelyConfig = Omit<ConfigInput, 'auth'> & { auth?: Partial<ConfigInput['auth']> };
export type ResolvedConfig = z.output<typeof configSchema>;
export type LyvelyEnv = Record<string, string | undefined>;

/** Convenience outside of production. The defaults of the schema are the safe ones. */
const developmentDefaults: LyvelyConfig = {
  registrationMode: 'public',
  auth: { jwtSecret: 'dev-secret-change-me', verifyEmail: false },
  allowedOrigins: ['http://localhost:3000'],
  mail: { url: 'console' },
  appUrl: 'http://localhost:3000',
  log: { level: 'debug', pretty: true },
};

/** Development defaults, without log output that would clutter test results. */
const testDefaults: LyvelyConfig = {
  ...developmentDefaults,
  log: { level: 'silent', pretty: false },
};

const productionDefaults: LyvelyConfig = {
  auth: { cookieSecure: true },
  // 180 days; browsers only accept it over HTTPS, so it has no effect on plain HTTP.
  http: { hsts: { maxAge: 15_552_000 } },
};

/** Only secrets and values that differ per deployment; everything else belongs into the configuration. */
function configFromEnv(env: LyvelyEnv): LyvelyConfig {
  return {
    registrationMode: env.LYVELY_REGISTRATION_MODE as LyvelyConfig['registrationMode'],
    auth: { jwtSecret: env.LYVELY_JWT_SECRET },
    allowedOrigins: env.LYVELY_ALLOWED_ORIGINS?.split(','),
    mail: { url: env.LYVELY_SMTP_URL },
    appUrl: env.LYVELY_APP_URL,
    cors: env.LYVELY_CORS_ORIGINS ? { origin: env.LYVELY_CORS_ORIGINS.split(',') } : undefined,
    contactMail: env.LYVELY_CONTACT_MAIL,
    admins: env.LYVELY_ADMIN_EMAILS?.split(',').map((email) => email.trim()),
    http: {
      trustProxy: parseTrustProxy(env.LYVELY_TRUST_PROXY),
      tls:
        env.LYVELY_TLS_CERT && env.LYVELY_TLS_KEY
          ? { cert: env.LYVELY_TLS_CERT, key: env.LYVELY_TLS_KEY }
          : undefined,
    },
    log: { level: env.LYVELY_LOG_LEVEL as NonNullable<LyvelyConfig['log']>['level'] },
  };
}

/** `true`, `false` or a number of proxies; anything else is passed on, so validation reports it. */
function parseTrustProxy(value: string | undefined): boolean | number | undefined {
  if (value === undefined || value === '') return undefined;
  if (value === 'true' || value === 'false') return value === 'true';
  return /^\d+$/.test(value) ? Number(value) : (value as never);
}

/** Merges the defaults, the environment and `config`, in this order. Lists are replaced, not combined. */
export function resolveConfig(
  config: LyvelyConfig = {},
  env: LyvelyEnv = process.env
): ResolvedConfig {
  const defaults =
    env.NODE_ENV === 'production'
      ? productionDefaults
      : env.NODE_ENV === 'test'
        ? testDefaults
        : developmentDefaults;
  const merged = mergeWith({}, defaults, configFromEnv(env), config, (_, value) =>
    isArray(value) ? value : undefined
  );
  const result = configSchema.safeParse(merged);
  if (!result.success) {
    throw new Error(`Invalid Lyvely configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
