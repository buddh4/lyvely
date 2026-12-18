import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/testing';
import { EventBus } from '../platform/events';
import type { Logger } from '../platform/logger';
import { users } from '../users/users.tables';
import { crudTransaction, tableCrud, tableEvent } from './table-crud';

const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));

function createEventBus() {
  const error = vi.fn();
  return { events: new EventBus({ error } as unknown as Logger), error };
}

describe('tableCrud & crudTransaction', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.migrate(migrationsFolder);
  });

  afterAll(async () => {
    await database.close();
  });

  it('emits created, updated, and deleted events for insert/update/delete by id', async () => {
    const { events } = createEventBus();
    const seen: string[] = [];

    events.on(tableEvent(users, 'created'), ({ row }) => {
      seen.push(`created:${row.email}`);
    });
    events.on(tableEvent(users, 'updated'), ({ row }) => {
      seen.push(`updated:${row.displayName}`);
    });
    events.on(tableEvent(users, 'deleted'), ({ row }) => {
      seen.push(`deleted:${row.email}`);
    });

    const crud = tableCrud(database.db, events);
    const created = await crud.insert(users, {
      email: 'crud-by-id@lyvely.test',
      displayName: 'Alice',
      passwordHash: '-',
    });
    const updated = await crud.update(users, created.id, { displayName: 'Alice Updated' });
    const deleted = await crud.delete(users, created.id);

    expect(updated?.displayName).toBe('Alice Updated');
    expect(deleted?.id).toBe(created.id);
    expect(seen).toEqual([
      'created:crud-by-id@lyvely.test',
      'updated:Alice Updated',
      'deleted:crud-by-id@lyvely.test',
    ]);
  });

  it('supports batch insert and SQL where conditions for update/delete', async () => {
    const { events } = createEventBus();
    const createdEmails: string[] = [];
    const deletedEmails: string[] = [];

    events.on(tableEvent(users, 'created'), ({ row }) => {
      createdEmails.push(row.email);
    });
    events.on(tableEvent(users, 'deleted'), ({ row }) => {
      deletedEmails.push(row.email);
    });

    const crud = tableCrud(database.db, events);
    const inserted = await crud.insert(users, [
      { email: 'batch-1@lyvely.test', displayName: 'Batch', passwordHash: '-' },
      { email: 'batch-2@lyvely.test', displayName: 'Batch', passwordHash: '-' },
    ]);
    expect(inserted).toHaveLength(2);
    expect(createdEmails).toEqual(['batch-1@lyvely.test', 'batch-2@lyvely.test']);

    const updated = await crud.update(users, eq(users.displayName, 'Batch'), {
      displayName: 'Batch2',
    });
    expect(updated).toHaveLength(2);

    const deleted = await crud.delete(users, eq(users.displayName, 'Batch2'));
    expect(deleted).toHaveLength(2);
    expect(deletedEmails).toEqual(['batch-1@lyvely.test', 'batch-2@lyvely.test']);
  });

  it('rolls back crudTransaction when a listener fails', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);
    const created = await crud.insert(users, {
      email: 'rollback@lyvely.test',
      displayName: 'Rollback',
      passwordHash: '-',
    });

    const off = events.on(tableEvent(users, 'deleted'), () => {
      throw new Error('handler failed');
    });
    try {
      await expect(
        crudTransaction(database.db, events, async (_tx, txCrud) => {
          await txCrud.delete(users, created.id);
        })
      ).rejects.toThrow('handler failed');
    } finally {
      off();
    }

    const [stillThere] = await database.db.select().from(users).where(eq(users.id, created.id));
    expect(stillThere?.id).toBe(created.id);
  });

  it('combines id with an extra where guard and preserves transaction emit options', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);
    const updatedNames: string[] = [];
    events.on(tableEvent(users, 'updated'), ({ row }) => {
      updatedNames.push(row.displayName);
    });

    const created = await crud.insert(users, {
      email: 'guard@lyvely.test',
      displayName: 'Original',
      passwordHash: '-',
    });

    const skipped = await crud.update(
      users,
      created.id,
      { displayName: 'ShouldNotApply' },
      { where: eq(users.displayName, 'WrongName') }
    );
    expect(skipped).toBeUndefined();
    expect(updatedNames).toEqual([]);

    const applied = await crud.update(
      users,
      created.id,
      { displayName: 'Matched' },
      { where: eq(users.displayName, 'Original') }
    );
    expect(applied?.displayName).toBe('Matched');
    expect(updatedNames).toEqual(['Matched']);

    const off = events.on(tableEvent(users, 'updated'), () => {
      throw new Error('guard rollback');
    });
    try {
      await expect(
        crudTransaction(database.db, events, async (_tx, txCrud) => {
          await txCrud.update(
            users,
            created.id,
            { displayName: 'RolledBack' },
            { where: eq(users.displayName, 'Matched') }
          );
        })
      ).rejects.toThrow('guard rollback');
    } finally {
      off();
    }

    const [row] = await database.db.select().from(users).where(eq(users.id, created.id));
    expect(row?.displayName).toBe('Matched');
  });

  it('parenthesizes raw SQL OR guards so they cannot bypass the id restriction', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);

    const target = await crud.insert(users, {
      email: 'or-target@lyvely.test',
      displayName: 'Target',
      passwordHash: '-',
    });
    const bystander = await crud.insert(users, {
      email: 'or-bystander@lyvely.test',
      displayName: 'Bystander',
      passwordHash: '-',
    });

    await crud.delete(users, target.id, {
      where: sql`${users.displayName} = 'Other' OR ${users.displayName} = 'Bystander'`,
    });

    const [stillTarget] = await database.db.select().from(users).where(eq(users.id, target.id));
    const [stillBystander] = await database.db
      .select()
      .from(users)
      .where(eq(users.id, bystander.id));
    expect(stillTarget?.id).toBe(target.id);
    expect(stillBystander?.id).toBe(bystander.id);
  });

  it('throws when the primary where condition is undefined even if an extra guard is passed', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);

    const created = await crud.insert(users, {
      email: 'undef-where@lyvely.test',
      displayName: 'KeepMe',
      passwordHash: '-',
    });

    await expect(
      crud.delete(users, undefined, { where: eq(users.displayName, 'KeepMe') })
    ).rejects.toThrow('Missing where condition for users');

    const [stillThere] = await database.db.select().from(users).where(eq(users.id, created.id));
    expect(stillThere?.id).toBe(created.id);
  });

  it('keeps rollback enabled when crudTransaction is called with partial options', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);
    const created = await crud.insert(users, {
      email: 'partial-opts@lyvely.test',
      displayName: 'PartialOpts',
      passwordHash: '-',
    });

    const off = events.on(tableEvent(users, 'deleted'), () => {
      throw new Error('partial opts failure');
    });
    try {
      await expect(
        crudTransaction(
          database.db,
          events,
          async (_tx, txCrud) => {
            await txCrud.delete(users, created.id);
          },
          { sequential: true }
        )
      ).rejects.toThrow('partial opts failure');
    } finally {
      off();
    }

    const [stillThere] = await database.db.select().from(users).where(eq(users.id, created.id));
    expect(stillThere?.id).toBe(created.id);
  });
});
