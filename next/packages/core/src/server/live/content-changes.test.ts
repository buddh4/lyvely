import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase } from '../../testing';
import type { LiveSyncMessage } from '@/shared';
import type { Database } from '../db/database';
import { coreModule } from '../app/core.module';
import { resolveConfig } from '../platform/config';
import { LyvelyPlatform } from '../platform/platform';
import { content } from '../content/content.tables';
import { users } from '../users/users.tables';
import { memberships, workspaces } from '../workspaces/workspaces.tables';
import { watchEntityChanges } from './entity-changes';
import type { LiveSync, LiveSession } from './live-sync';

let database: Database;
const uid = randomUUID();
const wid = randomUUID();
const servers: Array<{
  sync: LiveSync;
  session: LiveSession;
  received: LiveSyncMessage[];
  stop: () => Promise<void>;
}> = [];

/** A server with its own listener and one member session watching all content of the workspace. */
async function startServer() {
  const platform = new LyvelyPlatform(
    resolveConfig({ auth: { jwtSecret: 'a-test-secret-of-length' } }),
    [coreModule]
  );
  const sync = platform.liveSync;
  const stop = await watchEntityChanges(database, sync);
  const user = { id: uid, email: 'live@test.local', displayName: 'Live', role: 'user' as const };
  const session = await sync.openSession({ db: database.db, platform, user });
  await sync.subscribe(session, {
    key: 'all',
    entity: 'content',
    scope: 'workspace',
    params: { wid },
    snapshot: false,
  });
  const received: LiveSyncMessage[] = [];
  void (async () => {
    for await (const message of session.messages()) {
      // Only changes of the content subscription, not the user's default subscriptions.
      if ('keys' in message && message.keys.includes('all')) {
        received.push(message);
      }
    }
  })();
  const server = { sync, session, received, stop };
  servers.push(server);
  return server;
}

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
  await database.db
    .insert(users)
    .values({ id: uid, email: 'live@test.local', displayName: 'Live', passwordHash: '-' });
  await database.db
    .insert(workspaces)
    .values({ id: wid, name: 'Live', handle: 'live', type: 'user', visibility: 8, ownerId: uid });
  await database.db.insert(memberships).values({ wid, uid, role: 'member' });
});

afterAll(async () => {
  for (const server of servers) {
    server.sync.closeSession(server.session);
    await server.stop();
  }
  await database?.close();
});

it('tracks direct SQL, rollback, soft/hard deletion and audience changes', async () => {
  // A member: sees content up to visibility 3.
  const { received } = await startServer();
  const cid = randomUUID();
  // Raw SQL bypasses Drizzle hooks and all content service functions.
  await database.db.execute(sql`INSERT INTO content (id, wid, type, text, visibility, created_by)
    VALUES (${cid}, ${wid}, 'message', 'raw insert', 3, ${uid})`);
  await expect.poll(() => received.length).toBe(1);
  expect(received[0]).toMatchObject({
    kind: 'sync.upsert',
    keys: ['all'],
    model: { id: cid, content: { text: 'raw insert' } },
  });

  await expect(
    database.db.transaction(async (tx) => {
      await tx.update(content).set({ text: 'rolled back' }).where(eq(content.id, cid));
      throw new Error('rollback');
    })
  ).rejects.toThrow('rollback');
  // A following committed notification is a barrier: there must be no rollback event before it.
  await database.db.execute(sql`UPDATE content SET text = 'committed edit' WHERE id = ${cid}`);
  await expect.poll(() => received.length).toBe(2);
  expect(received[1]).toMatchObject({
    kind: 'sync.upsert',
    model: { content: { text: 'committed edit' } },
  });

  // Members can't see owner-only content.
  await database.db.update(content).set({ visibility: 0 }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(3);
  expect(received[2]).toEqual({ kind: 'sync.remove', keys: ['all'], entity: 'content', id: cid });
  await database.db.update(content).set({ visibility: 3 }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(4);
  expect(received[3]).toMatchObject({ kind: 'sync.upsert', model: { id: cid } });

  await database.db.update(content).set({ deletedAt: new Date() }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(5);
  expect(received[4]).toMatchObject({ kind: 'sync.remove', id: cid });
  await database.db.update(content).set({ deletedAt: null }).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(6);
  await database.db.delete(content).where(eq(content.id, cid));
  await expect.poll(() => received.length).toBe(7);
  expect(received[6]).toMatchObject({ kind: 'sync.remove', id: cid });
});

it('fans database changes out to independent servers', async () => {
  const first = await startServer();
  const second = await startServer();
  const cid = randomUUID();
  await database.db
    .insert(content)
    .values({ id: cid, wid, type: 'message', text: 'fan out', visibility: 3, createdBy: uid });
  await expect.poll(() => first.received.length).toBe(1);
  await expect.poll(() => second.received.length).toBe(1);
  expect(second.received[0]).toMatchObject({ kind: 'sync.upsert', model: { id: cid } });
});

it('asks snapshot-less subscriptions to reload after a notification gap', async () => {
  const server = await startServer();
  await server.sync.resync();
  await expect.poll(() => server.received.at(-1)).toEqual({ kind: 'sync.resync', keys: ['all'] });
});
