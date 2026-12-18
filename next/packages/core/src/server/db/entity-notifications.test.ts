import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase } from '../../testing';
import { users } from '../users/users.tables';
import { workspaces } from '../workspaces/workspaces.tables';
import type { Database } from './database';

let database: Database;
const uid = randomUUID();

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate(fileURLToPath(new URL('../../../drizzle', import.meta.url)));
  await database.db
    .insert(users)
    .values({ id: uid, email: 'metadata@test.local', displayName: 'Metadata', passwordHash: '-' });
});

afterAll(async () => {
  await database?.close();
});

it('tracks workspaces without content-specific columns and only exposes access values and changed columns', async () => {
  const received: unknown[] = [];
  const stop = await database.listen(
    'lyvely_entities',
    (payload) => received.push(JSON.parse(payload)),
    () => undefined
  );
  const wid = randomUUID();
  try {
    await database.db.insert(workspaces).values({
      id: wid,
      name: 'Not in payload',
      handle: 'metadata',
      type: 'user',
      visibility: 8,
      ownerId: uid,
    });
    await expect.poll(() => received.length).toBe(1);
    const initial = { id: wid, visibility: 8, oid: null, deleted: false };
    expect(received[0]).toEqual({
      schema: 'public',
      table: 'workspaces',
      operation: 'INSERT',
      previous: null,
      current: initial,
      changed: null,
    });

    await expect(
      database.db.transaction(async (tx) => {
        await tx.update(workspaces).set({ visibility: 0 }).where(eq(workspaces.id, wid));
        throw new Error('rollback');
      })
    ).rejects.toThrow('rollback');
    // Updates that change nothing don't notify.
    await database.db.execute(sql`UPDATE workspaces SET name = name WHERE id = ${wid}`);
    await database.db.execute(
      sql`UPDATE workspaces SET visibility = 3, name = 'Renamed' WHERE id = ${wid}`
    );
    await expect.poll(() => received.length).toBe(2);
    expect(received[1]).toEqual({
      schema: 'public',
      table: 'workspaces',
      operation: 'UPDATE',
      previous: initial,
      current: { ...initial, visibility: 3 },
      changed: ['name', 'visibility'],
    });

    await database.db.delete(workspaces).where(eq(workspaces.id, wid));
    await expect.poll(() => received.length).toBe(3);
    expect(received[2]).toEqual({
      schema: 'public',
      table: 'workspaces',
      operation: 'DELETE',
      previous: { ...initial, visibility: 3 },
      current: null,
      changed: null,
    });
  } finally {
    await stop();
  }
});

it('maps different column names and a configurable soft-delete column', async () => {
  await database.db.execute(
    sql`CREATE TABLE tracked_notes (note_key text PRIMARY KEY, group_key text, removed_on timestamptz, body text)`
  );
  await database.db
    .execute(sql`CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE ON tracked_notes
    FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
      'lyvely_notes', '{"id":"note_key","wid":"group_key"}', 'removed_on'
    )`);
  const received: unknown[] = [];
  const stop = await database.listen(
    'lyvely_notes',
    (payload) => received.push(JSON.parse(payload)),
    () => undefined
  );
  try {
    await database.db.execute(
      sql`INSERT INTO tracked_notes VALUES ('note', 'group', NULL, 'not exposed')`
    );
    await expect.poll(() => received.length).toBe(1);
    expect(received[0]).toMatchObject({ current: { id: 'note', wid: 'group', deleted: false } });
    await database.db.execute(
      sql`UPDATE tracked_notes SET removed_on = now() WHERE note_key = 'note'`
    );
    await expect.poll(() => received.length).toBe(2);
    expect(received[1]).toMatchObject({
      previous: { deleted: false },
      current: { id: 'note', wid: 'group', deleted: true },
      changed: ['removed_on'],
    });
    expect(JSON.stringify(received)).not.toContain('not exposed');
  } finally {
    await stop();
  }
});

it('rejects misspelled column mappings instead of emitting null routing identifiers', async () => {
  await database.db.execute(sql`CREATE TABLE invalid_notification_mapping (id text)`);
  await database.db
    .execute(sql`CREATE TRIGGER invalid_change AFTER INSERT ON invalid_notification_mapping
    FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_invalid', '{"id":"missing_column"}')`);
  let error: unknown;
  try {
    await database.db.execute(sql`INSERT INTO invalid_notification_mapping VALUES ('invalid')`);
  } catch (caught) {
    error = caught;
  }
  // Drizzle wraps the PostgreSQL exception as a cause.
  expect(error).toBeDefined();
  expect(String((error as Error & { cause?: unknown }).cause ?? error)).toContain(
    'Invalid notification column mapping'
  );
});
