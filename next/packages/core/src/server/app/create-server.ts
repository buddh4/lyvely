import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createAdaptorServer } from '@hono/node-server';
import { ORPCError, onError, type Router } from '@orpc/server';
import { RPCHandler as FetchRPCHandler } from '@orpc/server/fetch';
import { ResponseHeadersPlugin, SimpleCsrfProtectionHandlerPlugin } from '@orpc/server/plugins';
import { RPCHandler as WsRPCHandler } from '@orpc/server/ws';
import { Hono } from 'hono';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';
import type { BaseContext } from '../rpc/context';

export interface HttpServerOptions {
  router: Router<any, BaseContext>;
  db: Db;
  platform: LyvelyPlatform;
}

const HEARTBEAT_MS = 30_000;

/**
 * Serves the router over HTTP (`POST /rpc/*`) and WebSocket (`/ws`).
 * Both transports run the same procedures with the same context. Use `createLyvelyServer` unless you need
 * only the transport.
 */
export function createHttpServer({ router, db, platform }: HttpServerOptions) {
  const httpHandler = new FetchRPCHandler(router, {
    plugins: [new ResponseHeadersPlugin(), new SimpleCsrfProtectionHandlerPlugin()],
    clientInterceptors: [onError(logUnexpectedError)],
  });
  const wsHandler = new WsRPCHandler(router, { clientInterceptors: [onError(logUnexpectedError)] });

  const context = (reqHeaders: Headers): BaseContext => ({ db, platform, reqHeaders });

  const app = new Hono();
  app.get('/health', (c) => c.json({ ok: true }));
  app.use('/rpc/*', async (c, next) => {
    const { matched, response } = await httpHandler.handle(c.req.raw, {
      prefix: '/rpc',
      context: context(c.req.raw.headers),
    });
    if (matched) return response;
    await next();
  });

  const server = createAdaptorServer({ fetch: app.fetch }) as Server;
  const wss = new WebSocketServer({ noServer: true });
  const alive = new WeakSet<WebSocket>();

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    if (pathname !== '/ws' || (origin !== undefined && !platform.config.allowedOrigins.includes(origin))) {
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
