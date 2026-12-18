import { execFileSync } from 'node:child_process';
import { request } from 'node:https';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pino } from 'pino';
import { createTestDatabase } from '@lyvely/core/testing';
import { resolveClientIp, type LyvelyConfig, type Logger } from '@lyvely/core/server';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';

const servers: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>[] = [];
afterAll(async () => {
  await Promise.all(servers.map((server) => server.stop()));
});

const hasOpenssl = (() => {
  try {
    execFileSync('openssl', ['version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function start(
  options: {
    config?: LyvelyConfig;
    env?: Record<string, string>;
    logger?: Logger;
    staticRoot?: string;
  } = {}
) {
  const server = await createApp({
    env: { NODE_ENV: 'test', ...options.env },
    config: options.config,
    logger: options.logger,
    staticRoot: options.staticRoot,
    database: await createTestDatabase(),
  }).start({ port: 0 });
  servers.push(server);
  return `http://127.0.0.1:${server.address.port}`;
}

describe('resolveClientIp', () => {
  it('uses the peer address unless proxies are trusted', () => {
    expect(resolveClientIp('10.0.0.1', '1.2.3.4', false)).toBe('10.0.0.1');
    expect(resolveClientIp('10.0.0.1', undefined, true)).toBe('10.0.0.1');
  });

  it('takes the first entry of X-Forwarded-For when all proxies are trusted', () => {
    expect(resolveClientIp('10.0.0.1', '1.2.3.4, 10.0.0.2', true)).toBe('1.2.3.4');
  });

  it('skips the given number of proxies from the end of the chain', () => {
    // A client can prepend anything; only the entry added by the trusted proxy counts.
    expect(resolveClientIp('10.0.0.1', '6.6.6.6, 1.2.3.4', 1)).toBe('1.2.3.4');
    expect(resolveClientIp('10.0.0.1', '6.6.6.6, 1.2.3.4, 10.0.0.2', 2)).toBe('1.2.3.4');
    expect(resolveClientIp('10.0.0.1', '1.2.3.4', 5)).toBe('1.2.3.4');
  });
});

describe('http', () => {
  it('sends security headers and the contact address', async () => {
    const baseUrl = await start({ config: { contactMail: 'support@lyvely.test' } });
    const response = await fetch(`${baseUrl}/rpc/app/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'orpc' },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ json: { contactMail: 'support@lyvely.test' } });
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(response.headers.get('strict-transport-security')).toBeNull();
  });

  it('compresses responses above 1 KB unless disabled', async () => {
    const staticRoot = await mkdtemp(join(tmpdir(), 'lyvely-http-'));
    await writeFile(
      join(staticRoot, 'index.html'),
      `<!doctype html><title>Lyvely</title>${'<p>Hello</p>'.repeat(200)}`
    );
    const headers = { 'accept-encoding': 'gzip' };

    const compressed = await fetch(`${await start({ staticRoot })}/`, { headers });
    expect(compressed.headers.get('content-encoding')).toBe('gzip');
    expect(await compressed.text()).toContain('<title>Lyvely</title>');

    const plain = await fetch(
      `${await start({ staticRoot, config: { http: { compression: false } } })}/`,
      { headers }
    );
    expect(plain.headers.get('content-encoding')).toBeNull();
  });

  it('sends HSTS in production and leaves out a disabled CSP', async () => {
    const baseUrl = await start({
      env: { NODE_ENV: 'production', LYVELY_JWT_SECRET: 'a-production-secret' },
      config: { http: { contentSecurityPolicy: false } },
    });
    const response = await fetch(`${baseUrl}/health`);
    expect(response.headers.get('strict-transport-security')).toBe('max-age=15552000');
    expect(response.headers.get('content-security-policy')).toBeNull();
  });

  it.skipIf(!hasOpenssl)('serves HTTPS with a configured certificate', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lyvely-tls-'));
    const [cert, key] = [join(dir, 'cert.pem'), join(dir, 'key.pem')];
    const subject = ['-subj', '/CN=localhost', '-days', '1'];
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, ...subject],
      {
        stdio: 'ignore',
      }
    );
    const url = new URL(
      '/health',
      (await start({ config: { http: { tls: { cert, key } } } })).replace('http:', 'https:')
    );

    const body = await new Promise<string>((resolve, reject) => {
      request(url, { rejectUnauthorized: false }, (response) => {
        let data = '';
        response.on('data', (chunk) => (data += chunk));
        response.on('end', () => resolve(data));
      })
        .on('error', reject)
        .end();
    });
    expect(JSON.parse(body)).toEqual({ ok: true });
  });

  it('logs requests with the client IP from a trusted proxy', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const logger = pino(
      { level: 'info' },
      { write: (line: string) => void lines.push(JSON.parse(line)) }
    );
    const baseUrl = await start({ config: { http: { trustProxy: 1 } }, logger });

    await fetch(`${baseUrl}/avatars/unknown`, {
      headers: { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' },
    });
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: 'request',
        method: 'GET',
        path: '/avatars/unknown',
        status: 404,
        ip: '1.2.3.4',
      })
    );
  });
});
