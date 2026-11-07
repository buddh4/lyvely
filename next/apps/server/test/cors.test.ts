import { once } from 'node:events';
import { resolveConfig } from '@lyvely/core/server';
import { createTestDatabase } from '@lyvely/core/testing';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { createApp } from '../src/lyvely';
import { signUp } from './helpers';

const WEB_ORIGIN = 'https://app.example.test';

async function start(env: NodeJS.ProcessEnv) {
  const config = loadConfig({ NODE_ENV: 'test', ...env });
  const app = await createApp(config, await createTestDatabase()).start({ port: 0 });
  return { app, baseUrl: `http://127.0.0.1:${app.address.port}` };
}

const preflight = (baseUrl: string, origin: string) =>
  fetch(`${baseUrl}/rpc/app/config`, {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,x-csrf-token',
    },
  });

describe('cors', () => {
  let server: Awaited<ReturnType<typeof start>>;

  beforeAll(async () => {
    server = await start({ LYVELY_CORS_ORIGINS: WEB_ORIGIN });
  });

  afterAll(async () => {
    await server.app.stop();
  });

  it('allows preflight requests of a configured origin', async () => {
    const { headers } = await preflight(server.baseUrl, WEB_ORIGIN);
    expect(headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(headers.get('access-control-allow-credentials')).toBe('true');
    expect(headers.get('access-control-allow-methods')).toContain('POST');
    expect(headers.get('access-control-allow-headers')).toContain('x-csrf-token');
  });

  it('does not allow other origins', async () => {
    const { headers } = await preflight(server.baseUrl, 'https://evil.example.test');
    expect(headers.get('access-control-allow-origin')).toBeNull();
  });

  it('adds the headers to procedure calls, not to other routes', async () => {
    const call = await fetch(`${server.baseUrl}/rpc/auth/me`, {
      method: 'POST',
      headers: { origin: WEB_ORIGIN, 'x-csrf-token': 'orpc' },
    });
    expect(call.status).toBe(200);
    expect(call.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);

    const health = await fetch(`${server.baseUrl}/health`, { headers: { origin: WEB_ORIGIN } });
    expect(health.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('still requires the CSRF header', async () => {
    const call = await fetch(`${server.baseUrl}/rpc/auth/me`, { method: 'POST', headers: { origin: WEB_ORIGIN } });
    expect(call.status).toBe(403);
  });

  it('lets configured origins open a WebSocket', async () => {
    const url = server.baseUrl.replace('http', 'ws') + '/ws';
    const allowed = new WebSocket(url, { origin: WEB_ORIGIN });
    await once(allowed, 'open');
    allowed.close();

    const denied = new WebSocket(url, { origin: 'https://evil.example.test' });
    const [error] = await once(denied, 'error');
    expect((error as Error).message).toContain('403');
  });

  it('is disabled by default', async () => {
    const plain = await start({});
    const { headers } = await preflight(plain.baseUrl, WEB_ORIGIN);
    expect(headers.get('access-control-allow-origin')).toBeNull();
    await plain.app.stop();
  });
});

describe('session cookie', () => {
  it('uses the configured SameSite when signing in and out', async () => {
    const env = { LYVELY_COOKIE_SAME_SITE: 'none', LYVELY_JWT_SECRET: 'a-secret-for-this-test' };
    const config = loadConfig({ NODE_ENV: 'test', ...env });
    config.lyvely.auth.cookieSecure = true;
    const app = await createApp(config, await createTestDatabase()).start({ port: 0 });
    const baseUrl = `http://127.0.0.1:${app.address.port}`;

    const alice = await signUp(baseUrl, 'cookie-alice');
    const logout = await alice.jar.fetch(
      new Request(`${baseUrl}/rpc/auth/logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': 'orpc' },
        body: '{}',
      })
    );
    const [cookie] = logout.headers.getSetCookie();
    expect(cookie).toContain('SameSite=none');
    expect(cookie).toContain('Secure');
    await app.stop();
  });

  it('rejects SameSite none without Secure cookies', () => {
    const auth = { jwtSecret: 'a-secret-for-this-test', cookieSameSite: 'none' as const };
    expect(() => resolveConfig({ auth })).toThrow('none requires cookieSecure');
  });

  it('rejects a wildcard origin', () => {
    const auth = { jwtSecret: 'a-secret-for-this-test' };
    expect(() => resolveConfig({ auth, cors: { origin: ['*'] } })).toThrow();
  });
});
