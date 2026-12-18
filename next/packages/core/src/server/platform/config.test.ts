import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config';

const jwtSecret = 'a-secret-for-this-test';

describe('resolveConfig', () => {
  it('uses convenient defaults outside of production', () => {
    const config = resolveConfig({}, {});
    expect(config.registrationMode).toBe('public');
    expect(config.auth.jwtSecret).toBeTruthy();
    expect(config.auth.cookieSecure).toBe(false);
    expect(config.allowedOrigins).toEqual(['http://localhost:3000']);
  });

  it('uses safe defaults in production', () => {
    const config = resolveConfig({ auth: { jwtSecret } }, { NODE_ENV: 'production' });
    expect(config.registrationMode).toBe('none');
    expect(config.auth.cookieSecure).toBe(true);
    expect(config.allowedOrigins).toEqual([]);
  });

  it('prints mails outside of production and needs a transport in production', () => {
    expect(resolveConfig({}, {}).mail.url).toBe('console');
    expect(
      resolveConfig({ auth: { jwtSecret } }, { NODE_ENV: 'production' }).mail.url
    ).toBeUndefined();
    const env = { NODE_ENV: 'production', LYVELY_SMTP_URL: 'smtp://mail.test' };
    expect(resolveConfig({ auth: { jwtSecret } }, env).mail.url).toBe('smtp://mail.test');
  });

  it('requires a secret in production', () => {
    expect(() => resolveConfig({}, { NODE_ENV: 'production' })).toThrow('Set LYVELY_JWT_SECRET');
  });

  it('prefers the environment over defaults', () => {
    const config = resolveConfig(
      {},
      {
        NODE_ENV: 'production',
        LYVELY_JWT_SECRET: jwtSecret,
        LYVELY_REGISTRATION_MODE: 'public',
        LYVELY_ALLOWED_ORIGINS: 'https://a.test,https://b.test',
        LYVELY_CORS_ORIGINS: 'https://c.test',
      }
    );
    expect(config.auth.jwtSecret).toBe(jwtSecret);
    expect(config.registrationMode).toBe('public');
    expect(config.allowedOrigins).toEqual(['https://a.test', 'https://b.test']);
    expect(config.cors?.origin).toEqual(['https://c.test']);
  });

  it('prefers the given configuration over the environment', () => {
    const config = resolveConfig(
      { registrationMode: 'none', auth: { cookieName: 'custom' } },
      { LYVELY_REGISTRATION_MODE: 'public', LYVELY_JWT_SECRET: jwtSecret }
    );
    expect(config.registrationMode).toBe('none');
    expect(config.auth).toMatchObject({ cookieName: 'custom', jwtSecret });
  });

  it('replaces lists instead of combining them', () => {
    const config = resolveConfig(
      { allowedOrigins: ['https://only.test'] },
      { LYVELY_ALLOWED_ORIGINS: 'https://a.test,https://b.test' }
    );
    expect(config.allowedOrigins).toEqual(['https://only.test']);
  });

  it('rejects invalid environment values', () => {
    expect(() => resolveConfig({}, { LYVELY_REGISTRATION_MODE: 'open' })).toThrow(
      'registrationMode'
    );
  });

  it('reads http and log settings from the environment', () => {
    expect(resolveConfig({}, { LYVELY_TRUST_PROXY: '2' }).http.trustProxy).toBe(2);
    expect(resolveConfig({}, { LYVELY_TRUST_PROXY: 'true' }).http.trustProxy).toBe(true);
    expect(() => resolveConfig({}, { LYVELY_TRUST_PROXY: 'yes' })).toThrow('trustProxy');
    expect(resolveConfig({}, { LYVELY_LOG_LEVEL: 'warn' }).log.level).toBe('warn');
    expect(
      resolveConfig({}, { LYVELY_TLS_CERT: 'c.pem', LYVELY_TLS_KEY: 'k.pem' }).http.tls
    ).toEqual({ cert: 'c.pem', key: 'k.pem' });
  });

  it('logs nothing in tests and sends HSTS only in production', () => {
    expect(resolveConfig({}, { NODE_ENV: 'test' }).log).toEqual({ level: 'silent', pretty: false });
    expect(resolveConfig({}, {}).log).toEqual({ level: 'debug', pretty: true });
    expect(resolveConfig({}, {}).http.hsts.maxAge).toBe(0);
    expect(
      resolveConfig({ auth: { jwtSecret } }, { NODE_ENV: 'production' }).http.hsts.maxAge
    ).toBe(15_552_000);
  });
});
