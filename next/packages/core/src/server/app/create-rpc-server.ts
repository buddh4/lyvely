import { existsSync, realpathSync } from 'node:fs';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve, sep } from 'node:path';
import { createAdaptorServer } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { ORPCError, onError, type Router } from '@orpc/server';
import { RPCHandler as FetchRPCHandler } from '@orpc/server/fetch';
import { ResponseHeadersPlugin, SimpleCsrfProtectionHandlerPlugin } from '@orpc/server/plugins';
import { RPCHandler as WsRPCHandler } from '@orpc/server/ws';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Db } from '../db/database';
import { getAvatar } from '../avatars/avatars.service';
import type { LyvelyPlatform } from '../platform/platform';
import type { BaseContext } from '../rpc/context';

export interface RpcServerOptions {
  router: Router<any, BaseContext>;
  db: Db;
  platform: LyvelyPlatform;
  /** Folder of a built web app to serve next to the API. */
  staticRoot?: string;
}

const HEARTBEAT_MS = 30_000;

/**
 * Serves the router over HTTP (`POST /rpc/*`) and WebSocket (`/ws`).
 * Both transports run the same procedures with the same context. Use `createLyvelyServer` unless you need
 * only the transport.
 */
export function createRpcServer({ router, db, platform, staticRoot }: RpcServerOptions) {
  const httpHandler = new FetchRPCHandler(router, {
    plugins: [new ResponseHeadersPlugin(), new SimpleCsrfProtectionHandlerPlugin()],
    clientInterceptors: [onError(logUnexpectedError)],
  });
  const wsHandler = new WsRPCHandler(router, { clientInterceptors: [onError(logUnexpectedError)] });

  const context = (reqHeaders: Headers): BaseContext => ({ db, platform, reqHeaders });

  const app = new Hono();
  // HSTS is left to the HTTPS proxy, which knows whether it may apply to the domain.
  app.use(
    '*',
    secureHeaders({
      strictTransportSecurity: false,
      xFrameOptions: 'DENY',
      contentSecurityPolicy: { frameAncestors: ["'none'"] },
    })
  );
  app.get('/health', (c) => c.json({ ok: true }));
  app.get('/avatars/:id', async (c) => {
    const avatar = await getAvatar(db, platform.storage, c.req.param('id'));
    if (!avatar) return c.notFound();
    // Clients add the upload time to the url, so a cached image is never outdated.
    c.header('Cache-Control', c.req.query('v') ? 'public, max-age=31536000, immutable' : 'no-cache');
    c.header('X-Content-Type-Options', 'nosniff');
    return c.body(new Uint8Array(avatar.data), 200, { 'Content-Type': avatar.type });
  });
  const corsConfig = platform.config.cors;
  if (corsConfig) {
    app.use(
      '/rpc/*',
      cors({
        origin: corsConfig.origin,
        credentials: corsConfig.credentials,
        allowMethods: ['GET', 'POST'],
        allowHeaders: ['content-type', 'x-csrf-token', ...corsConfig.allowedHeaders],
        exposeHeaders: corsConfig.exposedHeaders,
      })
    );
  }
  app.use('/rpc/*', async (c, next) => {
    const { matched, response } = await httpHandler.handle(c.req.raw, {
      prefix: '/rpc',
      context: context(c.req.raw.headers),
    });
    if (matched) return response;
    await next();
  });
  if (staticRoot) {
    serveWebApp(app, staticRoot);
  }

  const server = createAdaptorServer({ fetch: app.fetch }) as Server;
  const wss = new WebSocketServer({ noServer: true });
  const alive = new WeakSet<WebSocket>();
  const wsOrigins = [...platform.config.allowedOrigins, ...(corsConfig?.origin ?? [])];

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    if (pathname !== '/ws' || (origin != null && !wsOrigins.includes(origin))) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      void wsHandler.upgrade(ws, { context: context(toHeaders(req.headers)) });
    });
  });

  // Drops connections that stopped answering pings, which also ends their subscriptions.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, HEARTBEAT_MS);

  return {
    app,
    server,
    listen(port: number, host?: string): Promise<AddressInfo> {
      return new Promise((resolve) => server.listen(port, host, () => resolve(server.address() as AddressInfo)));
    },
    async close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) {
        ws.terminate();
      }
      wss.close();
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    },
  };
}

/**
 * Serves the files of `staticRoot`, and `index.html` for every other path so the web app can handle its own routes.
 * Files in `assets` have hashed names and are cached forever; everything else is revalidated, so a deploy reaches
 * users right away. A missing asset stays a 404, otherwise an outdated page would receive HTML instead of a script.
 * Dotfiles and symlinks leading out of `staticRoot` are never served, in case they end up in the folder by accident.
 */
function serveWebApp(app: Hono, staticRoot: string) {
  const root = resolve(staticRoot);
  if (!existsSync(join(root, 'index.html'))) throw new Error(`No index.html found in staticRoot "${root}"`);

  const assets = join(root, 'assets') + sep;
  const onFound = (path: string, c: Context) => {
    c.header('Cache-Control', path.startsWith(assets) ? 'public, max-age=31536000, immutable' : 'no-cache');
  };

  app.all('/rpc/*', (c) => c.notFound());
  app.all('/ws', (c) => c.notFound());
  app.all('/health/*', (c) => c.notFound());
  app.all('/avatars/*', (c) => c.notFound());
  app.use('*', async (c, next) => {
    if (!isPublicFile(root, c.req.path)) return c.notFound();
    await next();
  });
  app.use('*', serveStatic({ root, onFound }));
  app.all('/assets/*', (c) => c.notFound());
  app.use('*', serveStatic({ root, path: 'index.html', onFound }));
}

/** Paths without a file pass, as they fall through to `index.html`. */
function isPublicFile(root: string, path: string) {
  if (/\/\.(?!well-known(\/|$))/.test(path)) return false;
  try {
    const realRoot = realpathSync(root);
    return `${realpathSync(join(root, path))}${sep}`.startsWith(`${realRoot}${sep}`);
  } catch {
    return true;
  }
}

function toHeaders(headers: IncomingHttpHeaders): Headers {
  const result = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) {
      value.forEach((v) => result.append(key, v));
    } else if (value !== undefined) {
      result.set(key, value);
    }
  }
  return result;
}

function logUnexpectedError(error: unknown) {
  if (error instanceof ORPCError && (error.defined || error.status < 500)) return;
  console.error(error);
}
