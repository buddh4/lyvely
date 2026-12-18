import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Db } from '../db/database';
import { createLogger } from '../platform/logger';
import { SessionConnections } from './session-connections';
import { activeSessionIds } from './session';

vi.mock('./session', () => ({ activeSessionIds: vi.fn() }));

const db = {} as Db;
const day = 86_400_000;
const session = (id: string, ttl = 30 * day) => ({ id, expiresAt: new Date(Date.now() + ttl) });
const log = createLogger({ level: 'silent', pretty: false });
let connections: SessionConnections;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(activeSessionIds)
    .mockReset()
    .mockImplementation(async (_, ids) => new Set(ids));
  connections = new SessionConnections(log);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('shares a timer until the last connection detaches and ignores stale detach calls', async () => {
  const auth = session('one');
  const first = await connections.attach(db, auth, vi.fn());
  const second = await connections.attach(db, auth, vi.fn());
  expect(vi.getTimerCount()).toBe(1);
  first();
  expect(vi.getTimerCount()).toBe(1);
  second();
  expect(vi.getTimerCount()).toBe(0);

  const close = vi.fn();
  await connections.attach(db, auth, close);
  second();
  connections.revoke(auth.id);
  expect(close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('rearms long timers and expires all remaining connections at the original deadline', async () => {
  const auth = session('one');
  const first = vi.fn();
  const second = vi.fn();
  await connections.attach(db, auth, first);
  vi.advanceTimersByTime(25 * day);
  await connections.attach(db, auth, second);
  vi.advanceTimersByTime(5 * day - 1);
  expect(first).not.toHaveBeenCalled();
  expect(second).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1);
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('clears timers immediately and continues closing streams and sessions after a callback throws', async () => {
  const error = vi.spyOn(log, 'error');
  const failure = new Error('close failed');
  const otherStream = vi.fn();
  const otherSession = vi.fn();
  const auth = session('one');
  await connections.attach(db, auth, () => {
    throw failure;
  });
  await connections.attach(db, auth, otherStream);
  await connections.attach(db, session('two'), otherSession);
  expect(vi.getTimerCount()).toBe(2);
  connections.closeAll();
  expect(vi.getTimerCount()).toBe(0);
  expect(error).toHaveBeenCalledWith({ err: failure }, expect.any(String));
  expect(otherStream).toHaveBeenCalledOnce();
  expect(otherSession).toHaveBeenCalledOnce();
});

it('closes an expired connection without scheduling a timer or querying the database', async () => {
  const close = vi.fn();
  await connections.attach(db, session('one', 0), close);
  expect(close).toHaveBeenCalledOnce();
  expect(activeSessionIds).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('still revalidates every attachment and releases the timer if validation finds a revocation', async () => {
  const auth = session('one');
  const first = vi.fn();
  const second = vi.fn();
  await connections.attach(db, auth, first);
  vi.mocked(activeSessionIds).mockResolvedValueOnce(new Set());
  await connections.attach(db, auth, second);
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
