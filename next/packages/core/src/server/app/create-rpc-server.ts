import { existsSync, readFileSync, realpathSync } from 'node:fs';
import type { IncomingHttpHeaders, IncomingMessage, Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join, resolve, sep } from 'node:path';
import type { Duplex } from 'node:stream';
import { createAdaptorServer, type HttpBindings } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { ORPCError, onError, type Router } from '@orpc/server';
import { RPCHandler as FetchRPCHandler } from '@orpc/server/fetch';
import { ResponseHeadersPlugin, SimpleCsrfProtectionHandlerPlugin } from '@orpc/server/plugins';
import { RPCHandler as WsRPCHandler } from '@orpc/server/ws';
import { Hono, type Context } from 'hono';
import { compress } from 'hono/compress';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { COMPRESSIBLE_CONTENT_TYPE_REGEX } from 'hono/utils/compress';
import { WebSocketServer, type WebSocket } from 'ws';
import { readSession } from '../auth/session';
import type { Db } from '../db/database';
import { getAvatar } from '../avatars/avatars.service';
import type { ResolvedConfig } from '../platform/config';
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
  const { http } = platform.config;
  const logUnexpectedError = (error: unknown) => {
    if (error instanceof ORPCError && (error.defined || error.status < 500)) return;
    platform.log.error({ err: error }, 'Procedure failed');
  };
  const httpHandler = new FetchRPCHandler(router, {
    plugins: [new ResponseHeadersPlugin(), new SimpleCsrfProtectionHandlerPlugin()],
    clientInterceptors: [onError(logUnexpectedError)],
  });
  const wsHandler = new WsRPCHandler(router, { clientInterceptors: [onError(logUnexpectedError)] });

  const context = (reqHeaders: Headers, clientIp: string | undefined): BaseContext => ({
    db,
    platform,
    reqHeaders,
    clientIp,
  });

  const app = new Hono<{ Bindings: HttpBindings }>();
  const clientIpOf = (c: Context<{ Bindings: HttpBindings }>) =>
    resolveClientIp(
      c.env.incoming.socket.remoteAddress,
      c.req.header('x-forwarded-for'),
      http.trustProxy
    );

  app.use('*', async (c, next) => {
    const started = performance.now();
    await next();
    if (c.req.path === '/health') return;
    platform.log.info(
      {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms: Math.round(performance.now() - started),
        ip: clientIpOf(c),
      },
      'request'
    );
  });
  if (http.compression) {
    // Event streams must reach clients right away, which a compressing stream would delay.
    app.use(
      '*',
      compress({
        contentTypeFilter: (type) =>
          COMPRESSIBLE_CONTENT_TYPE_REGEX.test(type) && !type.startsWith('text/event-stream'),
      })
    );
  }
  app.use(
    '*',
    secureHeaders({
      strictTransportSecurity: hstsHeader(http.hsts),
      xFrameOptions: 'DENY',
      contentSecurityPolicy: http.contentSecurityPolicy || undefined,
    })
  );
  app.get('/health', (c) => c.json({ ok: true }));
  app.get('/avatars/:id', async (c) => {
    const avatar = await getAvatar(db, platform.storage, c.req.param('id'));
    if (!avatar) return c.notFound();
    // Clients add the upload time to the url, so a cached image is never outdated.
    c.header(
      'Cache-Control',
      c.req.query('v') ? 'public, max-age=31536000, immutable' : 'no-cache'
    );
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
      context: context(c.req.raw.headers, clientIpOf(c)),
    });
    if (matched) return response;
    await next();
  });
  if (staticRoot) {
    serveWebApp(app, staticRoot);
  }

  const server = (
    http.tls
      ? createAdaptorServer({
          fetch: app.fetch,
          createServer: createHttpsServer,
          serverOptions: { cert: readFileSync(http.tls.cert), key: readFileSync(http.tls.key) },
        })
      : createAdaptorServer({ fetch: app.fetch })
  ) as Server;
  const wss = new WebSocketServer({ noServer: true });
  const alive = new WeakSet<WebSocket>();
  const wsOrigins = [...platform.config.allowedOrigins, ...(corsConfig?.origin ?? [])];

  const pending = new Set<Duplex>();

  async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    if (pathname !== '/ws' || (origin != null && !wsOrigins.includes(origin))) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }

    const clientIp = resolveClientIp(
      req.socket.remoteAddress,
      req.headers['x-forwarded-for'],
      http.trustProxy
    );
    const ctx = context(toHeaders(req.headers), clientIp);
    const auth = await readSession(ctx);
    if (socket.destroyed) return;

    if (auth) {
      // Register and revalidate before sending 101. Revocation can happen during either database read.
      const controller = new AbortController();
      const detach = await platform.sessionConnections.attach(db, auth.session, () => {
        controller.abort();
        socket.destroy();
      });
      if (socket.destroyed) {
        detach();
        return;
      }
      // The raw socket also closes if the WebSocket handshake is rejected.
      socket.once('close', () => {
        controller.abort();
        detach();
      });
      ctx.socketSession = { id: auth.session.id, signal: controller.signal };
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      void wsHandler.upgrade(ws, { context: ctx }).catch((error) => {
        logUnexpectedError(error);
        ws.terminate();
      });
    });
  }

  server.on('upgrade', (req, socket, head) => {
    // Until ws takes ownership, handle disconnects and shutdown during authentication.
    const onError = () => socket.destroy();
    socket.once('error', onError);
    pending.add(socket);
    void upgrade(req, socket, head)
      .catch((error) => {
        logUnexpectedError(error);
        socket.destroy();
      })
      .finally(() => {
        pending.delete(socket);
        socket.off('error', onError);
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
      return new Promise((resolve) =>
        server.listen(port, host, () => resolve(server.address() as AddressInfo))
      );
    },
    async close() {
      clearInterval(heartbeat);
      for (const socket of pending) {
        socket.destroy();
      }
      platform.sessionConnections.closeAll();
      for (const ws of wss.clients) {
        ws.terminate();
      }
      wss.close();
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    },
  };
}

/**
 * Serves the files of `staticRoot`, and `index.html` for every other path so the web app can handle its own routes.
 * Files in `assets` have hashed names and are cached forever; everything else is revalidated, so a deploy reaches
 * users right away. A missing asset stays a 404, otherwise an outdated page would receive HTML instead of a script.
 * Dotfiles and symlinks leading out of `staticRoot` are never served, in case they end up in the folder by accident.
 */
function serveWebApp(app: Hono<{ Bindings: HttpBindings }>, staticRoot: string) {
  const root = resolve(staticRoot);
  if (!existsSync(join(root, 'index.html'))) {
    throw new Error(`No index.html found in staticRoot "${root}"`);
  }

  const assets = join(root, 'assets') + sep;
  const onFound = (path: string, c: Context<{ Bindings: HttpBindings }>) => {
    c.header(
      'Cache-Control',
      path.startsWith(assets) ? 'public, max-age=31536000, immutable' : 'no-cache'
    );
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

/**
 * The client's address. With `trustProxy`, it is read from `X-Forwarded-For`: `true` takes its first entry, a
 * number skips that many proxies from the end of the chain, where the server's own peer is the last proxy.
 */
export function resolveClientIp(
  remote: string | undefined,
  forwardedFor: string | string[] | undefined,
  trustProxy: boolean | number
): string | undefined {
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor;
  if (!trustProxy || !header) return remote;
  const chain = header
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (trustProxy === true) return chain[0] ?? remote;
  const hops = [remote, ...chain.reverse()];
  return hops[Math.min(trustProxy, hops.length - 1)];
}

function hstsHeader({
  maxAge,
  includeSubDomains,
  preload,
}: ResolvedConfig['http']['hsts']): string | false {
  if (!maxAge) return false;
  return [`max-age=${maxAge}`, includeSubDomains && 'includeSubDomains', preload && 'preload']
    .filter(Boolean)
    .join('; ');
}
