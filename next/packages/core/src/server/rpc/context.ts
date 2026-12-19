import { AsyncLocalStorage } from 'node:async_hooks';
import type { UserGlobalRole } from '@/shared';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';

/** Context every procedure starts with, provided by the HTTP and WebSocket handlers. */
export interface BaseContext {
  db: Db;
  platform: LyvelyPlatform;
  reqHeaders: Headers;
  /** Shared lifetime of streams on a tracked socket. RPCs still authenticate independently. */
  socketSession?: { id: string; signal: AbortSignal };
  /** Only present for HTTP requests; WebSocket calls cannot set cookies. */
  resHeaders?: Headers;
  /** Address of the client, from `X-Forwarded-For` if `http.trustProxy` allows it. */
  clientIp?: string;
}

export interface AuthSession {
  id: string;
  expiresAt: Date;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: UserGlobalRole;
}

const actorStorage = new AsyncLocalStorage<SessionUser | null>();

/** Runs `fn` with `actor` as the ambient actor for CRUD events emitted during its async execution. */
export function runWithActor<T>(actor: SessionUser | null, fn: () => T): T {
  return actorStorage.run(actor, fn);
}

/** The signed-in user of the active RPC call (or `runWithActor`), or `null` outside one. */
export function currentActor(): SessionUser | null {
  return actorStorage.getStore() ?? null;
}
