import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpClient, createWsClient } from '@lyvely/core/client';
import { createTestDatabase } from '@lyvely/core/testing';
import { WebSocket } from 'ws';
import type { LiveSyncMessage } from '@lyvely/core/shared';
import { createApp, type AppRouter } from '../src/lyvely';

export const ALLOWED_ORIGIN = 'http://allowed.test';

/** Uses PGlite, or a throwaway database on `TEST_DATABASE_URL` if set. */
export async function startTestServer() {
  const env = { NODE_ENV: 'test', LYVELY_ALLOWED_ORIGINS: ALLOWED_ORIGIN };
  // Uploads go to a temporary folder instead of the repository.
  const storage = { dir: await mkdtemp(join(tmpdir(), 'lyvely-test-')) };
  const app = await createApp({
    env,
    config: { storage },
    database: await createTestDatabase(),
  }).start({ port: 0 });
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

export async function accountStatusWithCookie(baseUrl: string, cookie: string) {
  const response = await fetch(`${baseUrl}/rpc/account/get`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': 'orpc', cookie },
    body: '{}',
  });
  return response.status;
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
export async function subscribeWorkspace(
  rpc: ReturnType<typeof createWsClient<AppRouter>>,
  wid: string
) {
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
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms)
    ),
  ]);
}

type WsRpc = ReturnType<typeof createWsClient<AppRouter>>;

/** Opens a `live.sync` session and buffers its messages. */
export async function openSync(rpc: WsRpc) {
  const stream = await rpc.live.sync();
  const messages: LiveSyncMessage[] = [];
  let notify: (() => void) | undefined;
  let ended = false;
  void (async () => {
    try {
      for await (const message of stream) {
        messages.push(message);
        notify?.();
      }
    } catch {
      // The socket closed.
    } finally {
      ended = true;
      notify?.();
    }
  })();

  /** Waits for the next message matching `predicate`; earlier, non-matching messages are dropped. */
  async function next(
    predicate: (message: LiveSyncMessage) => boolean = () => true
  ): Promise<LiveSyncMessage> {
    const deadline = Date.now() + 2_000;
    for (;;) {
      const index = messages.findIndex(predicate);
      if (index >= 0) {
        const [message] = messages.splice(0, index + 1).slice(-1);
        return message!;
      }
      if (ended) throw new Error('Sync stream ended');
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Timed out waiting for a sync message');
      await new Promise<void>((resolve) => {
        notify = resolve;
        setTimeout(resolve, remaining);
      });
    }
  }

  const ready = await next();
  if (ready.kind !== 'sync.ready') throw new Error('Expected sync.ready first');
  const sessionId = ready.sessionId;

  return {
    sessionId,
    next,
    /** The next message for a subscription key. */
    nextFor: (key: string) =>
      next(
        (message) =>
          ('key' in message && message.key === key) ||
          ('keys' in message && message.keys.includes(key))
      ),
    /** Messages received but not yet taken. */
    pending: () => [...messages],
    subscribe: (input: Omit<Parameters<WsRpc['live']['subscribe']>[0], 'sessionId'>) =>
      rpc.live.subscribe({ sessionId, ...input }),
    unsubscribe: (key: string) => rpc.live.unsubscribe({ sessionId, key }),
    stop: () => stream.return(undefined),
  };
}
