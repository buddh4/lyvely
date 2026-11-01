import { once } from 'node:events';
import { createHttpClient, createWsClient } from '@lyvely-next/core/client';
import { createTestDatabase } from '@lyvely-next/core/testing';
import { WebSocket } from 'ws';
import { loadConfig } from '../src/config';
import { createApp, type AppRouter } from '../src/lyvely';

export const ALLOWED_ORIGIN = 'http://allowed.test';

/** Uses PGlite, or a throwaway database on `TEST_DATABASE_URL` if set. */
export async function startTestServer() {
  const env = loadConfig({ NODE_ENV: 'test' });
  env.lyvely.allowedOrigins = [ALLOWED_ORIGIN];
  const app = await createApp(env, await createTestDatabase()).start({ port: 0 });
  return { app, baseUrl: `http://127.0.0.1:${app.address.port}` };
}

/** A fetch that keeps cookies between calls, like a browser does. */
export function createCookieJar() {
  const cookies = new Map<string, string>();

  return {
    header: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    fetch: async (request: Request, init?: RequestInit) => {
      const req = new Request(request, init);
      if (cookies.size) {
        req.headers.set('cookie', [...cookies].map(([n, v]) => `${n}=${v}`).join('; '));
      }

      const response = await fetch(req);
      for (const setCookie of response.headers.getSetCookie()) {
        const [pair = '', ...attributes] = setCookie.split(';');
        const [name = '', ...value] = pair.split('=');
        if (attributes.some((a) => a.trim().toLowerCase() === 'max-age=0')) {
          cookies.delete(name);
        } else {
          cookies.set(name, value.join('='));
        }
      }
      return response;
    },
  };
}

export function createClient(baseUrl: string) {
  const jar = createCookieJar();
  return { jar, rpc: createHttpClient<AppRouter>({ url: `${baseUrl}/rpc`, fetch: jar.fetch }) };
}

export async function signUp(baseUrl: string, name: string) {
  const { jar, rpc } = createClient(baseUrl);
  const user = await rpc.auth.register({
    email: `${name}@lyvely.test`,
    password: 'correct-horse-battery',
    displayName: name,
  });
  const [workspace] = await rpc.workspaces.mine();
  if (!workspace) throw new Error('Registration created no workspace');

  return { user, workspace, rpc, jar, connect: () => connectWs(baseUrl, { cookie: jar.header() }) };
}

export async function connectWs(baseUrl: string, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws`, { headers });
  await once(ws, 'open');
  return { ws, rpc: createWsClient<AppRouter>(ws) };
}

/** Subscribes to a workspace's live events and waits until the subscription is active. */
export async function subscribeWorkspace(rpc: ReturnType<typeof createWsClient<AppRouter>>, wid: string) {
  const iterator = await rpc.live.workspace({ wid });
  const ready = await iterator.next();
  if (ready.value?.kind !== 'live.ready') throw new Error('Expected live.ready first');

  return {
    async next() {
      const result = await withTimeout(iterator.next(), 2_000);
      if (result.done) throw new Error('Subscription ended');
      return result.value;
    },
    stop: () => iterator.return(undefined),
  };
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms)),
  ]);
}
