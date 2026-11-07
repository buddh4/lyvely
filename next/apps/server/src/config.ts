import type { LyvelyConfig } from '@lyvely/core/server';

export interface ServerEnv {
  databaseUrl?: string;
  port: number;
  staticRoot?: string;
  lyvely: LyvelyConfig;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  const production = env.NODE_ENV === 'production';
  const jwtSecret = env.LYVELY_JWT_SECRET ?? (production ? undefined : 'dev-secret-change-me');
  if (!jwtSecret) throw new Error('LYVELY_JWT_SECRET is required in production');

  return {
    databaseUrl: env.DATABASE_URL,
    port: Number(env.PORT ?? 8080),
    staticRoot: env.LYVELY_STATIC_ROOT,
    lyvely: {
      registrationMode: registrationMode(env.LYVELY_REGISTRATION_MODE ?? (production ? 'none' : 'public')),
      auth: { jwtSecret, cookieSecure: production, cookieSameSite: cookieSameSite(env.LYVELY_COOKIE_SAME_SITE ?? 'lax') },
      allowedOrigins: (env.LYVELY_ALLOWED_ORIGINS ?? 'http://localhost:3000').split(','),
      cors: env.LYVELY_CORS_ORIGINS ? { origin: env.LYVELY_CORS_ORIGINS.split(',') } : undefined,
    },
  };
}

function cookieSameSite(value: string): 'lax' | 'strict' | 'none' {
  if (value === 'lax' || value === 'strict' || value === 'none') return value;
  throw new Error(`LYVELY_COOKIE_SAME_SITE must be lax, strict or none, got "${value}"`);
}

function registrationMode(value: string): 'public' | 'invite' | 'none' {
  if (value === 'public' || value === 'invite' || value === 'none') return value;
  throw new Error(`LYVELY_REGISTRATION_MODE must be public, invite or none, got "${value}"`);
}
