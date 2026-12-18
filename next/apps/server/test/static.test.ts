import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';

/** Sends the path as it is. `fetch` normalizes `..` and encoded dots before they reach the server. */
function rawGet(port: number, path: string) {
  return new Promise<string>((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    });
    let data = '';
    socket.on('data', (chunk) => (data += chunk));
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

describe('static web app', () => {
  let base: string;
  let root: string;
  let port: number;
  let baseUrl: string;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), 'lyvely-static-'));
    root = join(base, 'dist');
    mkdirSync(join(root, 'assets'), { recursive: true });
    mkdirSync(join(root, '.well-known'));
    writeFileSync(join(base, 'outside.txt'), 'outside-secret');
    symlinkSync(join(base, 'outside.txt'), join(root, 'link.txt'));
    writeFileSync(join(root, '.env'), 'dotfile-secret');
    writeFileSync(join(root, '.well-known', 'security.txt'), 'contact');
    writeFileSync(join(root, 'index.html'), '<html>app</html>');
    writeFileSync(join(root, 'favicon.ico'), 'icon');
    writeFileSync(join(root, 'assets', 'main-abc123.js'), 'console.log(1)');

    const env = { NODE_ENV: 'test', LYVELY_STATIC_ROOT: root };
    const app = await createApp({ env, database: await createTestDatabase() }).start({ port: 0 });
    port = app.address.port;
    baseUrl = `http://127.0.0.1:${port}`;
    stop = app.stop;
  });

  afterAll(async () => {
    await stop();
    rmSync(base, { recursive: true });
  });

  it('serves index.html at the root and for routes of the web app', async () => {
    for (const path of ['/', '/workspaces/123']) {
      const response = await fetch(baseUrl + path);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/html');
      expect(response.headers.get('cache-control')).toBe('no-cache');
      expect(await response.text()).toBe('<html>app</html>');
    }
  });

  it('caches hashed assets forever and revalidates other files', async () => {
    const asset = await fetch(`${baseUrl}/assets/main-abc123.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect(await asset.text()).toBe('console.log(1)');

    const icon = await fetch(`${baseUrl}/favicon.ico`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get('cache-control')).toBe('no-cache');
  });

  it('answers 404 instead of index.html for missing assets and API paths', async () => {
    for (const path of ['/assets/main-old.js', '/rpc/unknown', '/ws', '/health/', '/health/sub']) {
      const response = await fetch(baseUrl + path);
      expect(response.status, path).toBe(404);
      expect(await response.text(), path).not.toContain('app');
    }
  });

  it('does not read files outside of the root', async () => {
    const paths = [
      '/../outside.txt',
      '/assets/../../outside.txt',
      '/%2e%2e/outside.txt',
      '/..%2foutside.txt',
      '/..\\outside.txt',
    ];
    for (const path of paths) {
      expect(await rawGet(port, path), path).not.toContain('outside-secret');
    }
  });

  it('does not serve dotfiles, except for .well-known', async () => {
    const dotfile = await fetch(`${baseUrl}/.env`);
    expect(dotfile.status).toBe(404);
    expect(await dotfile.text()).not.toContain('dotfile-secret');

    const wellKnown = await fetch(`${baseUrl}/.well-known/security.txt`);
    expect(await wellKnown.text()).toBe('contact');
  });

  it('does not follow symlinks out of the root', async () => {
    const response = await fetch(`${baseUrl}/link.txt`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('outside-secret');
  });

  it('accepts a root that is a symlink itself', async () => {
    const link = join(base, 'current');
    symlinkSync(root, link);
    const env = { NODE_ENV: 'test', LYVELY_STATIC_ROOT: link };
    const app = await createApp({ env, database: await createTestDatabase() }).start({ port: 0 });
    const response = await fetch(`http://127.0.0.1:${app.address.port}/assets/main-abc123.js`);
    expect(await response.text()).toBe('console.log(1)');
    await app.stop();
  });

  it('sends security headers on pages and API responses', async () => {
    for (const path of ['/', '/health']) {
      const { headers } = await fetch(baseUrl + path);
      expect(headers.get('x-content-type-options'), path).toBe('nosniff');
      expect(headers.get('x-frame-options'), path).toBe('DENY');
      expect(headers.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
      expect(headers.get('strict-transport-security'), path).toBeNull();
    }
  });

  it('keeps the API reachable', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('fails on start if the folder has no index.html', async () => {
    const env = { NODE_ENV: 'test', LYVELY_STATIC_ROOT: join(root, 'assets') };
    await expect(
      createApp({ env, database: await createTestDatabase() }).start({ port: 0 })
    ).rejects.toThrow('No index.html');
  });
});
