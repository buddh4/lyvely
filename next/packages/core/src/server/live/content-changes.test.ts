import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase } from '../../testing';
import type { Database } from '../db/database';
import { content } from '../content/content.tables';
import { users } from '../users/users.tables';
import { workspaces } from '../workspaces/workspaces.tables';
import { LiveBus } from './live.bus';
import { watchEntityChanges } from './entity-changes';
import type { ContentChangedEvent } from '@/shared';

let database: Database;
let stop: () => Promise<void>;
const live = new LiveBus();
const uid = randomUUID();
const wid = randomUUID();
const controller = new AbortController();
const received: Array<ContentChangedEvent | { kind: 'live.ready' }> = [];
let consuming: Promise<void>;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
  await database.db.insert(users).values({ id: uid, email: 'live@test.local', displayName: 'Live', passwordHash: '-' });
  await database.db.insert(workspaces).values({ id: wid, name: 'Live', handle: 'live', type: 'user', visibility: 8, ownerId: uid });
  stop = await watchEntityChanges(database, live);
  const events = live.subscribeWorkspace(wid, controller.signal);
  consuming = (async () => {
    try { for await (const event of events) received.push(event as ContentChangedEvent); }
    catch (error) { if (!controller.signal.aborted) throw error; }
  })();
});

afterAll(async () => {
  controller.abort();
  await consuming;
  await stop?.();
  await database?.close();
});

it('tracks direct SQL, rollback, soft/hard deletion and audience changes without service publishing', async () => {
  const cid = randomUUID();
  // Raw SQL bypasses Drizzle hooks and all content service functions.
  await database.db.execute(sql`INSERT INTO content (id, wid, type, text, visibility, created_by)
    VALUES (${cid}, ${wid}, 'message', 'raw insert', 3, ${uid})`);
  await expect.poll(() => received.length).toBe(1);
  expect(received[0]).toMatchObject({ action: 'created', cid, model: { content: { text: 'raw insert' } } });

  await expect(database.db.transaction(async (tx) => {
    await tx.update(content).set({ text: 'rolled back' }).where(eq(content.id, cid));
    throw new Error('rollback');
  })).rejects.toThrow('rollback');
  // A following committed notification is a barrier: there must be no rollback event before it.
  await database.db.execute(sql`UPDATE content SET text = 'committed edit' WHERE id = ${cid}`);
  await expect.poll(() => received.length).toBe(2);
  expect(received[1]).toMatchObject({ action: 'updated', model: { content: { text: 'committed edit' } } });

  await database.db.update(content).set({ visibility: 0 }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(4);
  expect(received[2]).toMatchObject({ action: 'deleted', visibility: 'member', model: null });
  expect(received[3]).toMatchObject({ action: 'updated', visibility: 'owner' });

  await database.db.update(content).set({ deletedAt: new Date() }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(5);
  expect(received[4]).toMatchObject({ action: 'deleted', model: null });

  await database.db.update(content).set({ deletedAt: null }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(6);
  await database.db.delete(content).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(7);
  expect(received[6]).toMatchObject({ action: 'deleted', model: null });
});

it('fans database changes out to independent server dispatchers', async () => {
  const otherLive = new LiveBus();
  const otherController = new AbortController();
  const otherEvents = otherLive.subscribeWorkspace(wid, otherController.signal);
  const otherStop = await watchEntityChanges(database, otherLive);
  const otherReceived: unknown[] = [];
  const otherConsuming = (async () => {
    try { for await (const event of otherEvents) otherReceived.push(event); }
    catch (error) { if (!otherController.signal.aborted) throw error; }
  })();
  try {
    const cid = randomUUID();
    const before = received.length;
    await database.db.insert(content).values({ id: cid, wid, type: 'message', text: 'fan out', visibility: 3, createdBy: uid });
    await expect.poll(() => otherReceived.length).toBe(1);
    await expect.poll(() => received.length).toBe(before + 1);
    expect(otherReceived[0]).toMatchObject({ cid, action: 'created' });
  } finally {
    otherController.abort();
    await otherConsuming;
    await otherStop();
  }
});

it('asks existing subscribers to replace their snapshot after a notification gap', async () => {
  const count = received.length;
  live.resyncWorkspaces();
  await expect.poll(() => received.length).toBe(count + 1);
  expect(received.at(-1)).toEqual({ kind: 'live.ready' });
});

it('releases an entity subscription even when its initial snapshot fails before iteration begins', async () => {
  const before = live.topicCount;
  const events = live.subscribeEntities('content', wid);
  expect(live.topicCount).toBe(before + 1);
  await events.return?.();
  expect(live.topicCount).toBe(before);
});
