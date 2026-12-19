import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/testing';
import { EventBus } from '../platform/events';
import type { Logger } from '../platform/logger';
import { runWithActor, type SessionUser } from '../rpc/context';
import { content } from '../content/content.tables';
import { auditColumns, users } from '../users/users.tables';
import { follows, workspaces } from '../workspaces/workspaces.tables';
import { baseColumns, softDeleteColumns } from './columns';
import { afterCommit, crudTransaction, tableCrud, tableEvent } from './table-crud';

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
        crudTransaction(database.db, events, async ({ crud: txCrud }) => {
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
        crudTransaction(database.db, events, async ({ crud: txCrud }) => {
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
          async ({ crud: txCrud }) => {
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

  it('propagates actor from runWithActor and crudTransaction options', async () => {
    const { events } = createEventBus();
    const actors: (string | null)[] = [];
    const alice: SessionUser = {
      id: '00000000-0000-7000-8000-000000000001',
      email: 'actor-alice@lyvely.test',
      displayName: 'Alice',
      role: 'user',
    };
    const bob: SessionUser = {
      id: '00000000-0000-7000-8000-000000000002',
      email: 'actor-bob@lyvely.test',
      displayName: 'Bob',
      role: 'user',
    };

    events.on(tableEvent(users, 'created'), ({ actor }) => {
      actors.push(actor?.displayName ?? null);
    });

    await runWithActor(alice, () =>
      crudTransaction(database.db, events, async ({ crud }) => {
        await crud.insert(users, {
          email: 'actor-from-als@lyvely.test',
          displayName: 'FromALS',
          passwordHash: '-',
        });
      })
    );

    await crudTransaction(
      database.db,
      events,
      async ({ crud }) => {
        await crud.insert(users, {
          email: 'actor-from-opt@lyvely.test',
          displayName: 'FromOpt',
          passwordHash: '-',
        });
      },
      { actor: bob }
    );

    expect(actors).toEqual(['Alice', 'Bob']);
  });

  it('defers afterCommit until outermost commit and discards rolled-back savepoints', async () => {
    const { events } = createEventBus();
    const log: string[] = [];

    events.on(tableEvent(users, 'created'), ({ row, afterCommit: schedule }) => {
      log.push(`in-tx:${row.displayName}`);
      schedule(async (rootDb) => {
        const [found] = await rootDb.select().from(users).where(eq(users.id, row.id));
        log.push(`after-commit:${found?.displayName ?? 'missing'}`);
      });
    });

    await crudTransaction(database.db, events, async ({ tx, crud: outerCrud }) => {
      await outerCrud.insert(users, {
        email: 'ac-outer@lyvely.test',
        displayName: 'Outer',
        passwordHash: '-',
      });

      // Caught inner rollback: its afterCommit callback must be discarded.
      await crudTransaction(tx, events, async ({ crud: innerCrud }) => {
        await innerCrud.insert(users, {
          email: 'ac-inner-fail@lyvely.test',
          displayName: 'InnerFail',
          passwordHash: '-',
        });
        throw new Error('savepoint rollback');
      }).catch(() => {});

      afterCommit(() => {
        log.push('after-commit:manual');
      });

      // Neither afterCommit callback should have run yet while still inside outer tx.
      expect(log).toEqual(['in-tx:Outer', 'in-tx:InnerFail']);
    });

    expect(log).toEqual([
      'in-tx:Outer',
      'in-tx:InnerFail',
      'after-commit:Outer',
      'after-commit:manual',
    ]);
  });

  it('soft-deletes rows idempotently and distinguishes soft vs hard delete via payload.soft', async () => {
    const { events } = createEventBus();
    const deletedEvents: Array<{ id: string; soft: boolean }> = [];
    events.on(tableEvent(content, 'deleted'), ({ row, soft }) => {
      deletedEvents.push({ id: row.id, soft });
    });

    const crud = tableCrud(database.db, events);
    const author = await crud.insert(users, {
      email: 'soft-del-author@lyvely.test',
      displayName: 'Author',
      passwordHash: '-',
    });
    const workspace = await crud.insert(workspaces, {
      name: 'SoftDeleteWS',
      handle: 'soft-del-ws',
      type: 'user',
      visibility: 1,
      ownerId: author.id,
    });
    const item = await crud.insert(content, {
      wid: workspace.id,
      type: 'message',
      createdBy: author.id,
      visibility: 1,
      config: {},
      state: {},
      streamAt: new Date(),
    });

    const first = await crud.softDelete(content, item.id);
    const second = await crud.softDelete(content, item.id);
    const purged = await crud.delete(content, item.id);

    expect(first?.deletedAt).toBeInstanceOf(Date);
    expect(second).toBeUndefined();
    expect(purged?.deletedAt).toBeInstanceOf(Date);
    expect(deletedEvents).toEqual([
      { id: item.id, soft: true },
      { id: item.id, soft: false },
    ]);
  });

  it('upserts and emits created on insert and updated on conflict', async () => {
    const { events } = createEventBus();
    const seen: string[] = [];
    events.on(tableEvent(users, 'created'), ({ row }) => {
      seen.push(`created:${row.id}:${row.displayName}`);
    });
    events.on(tableEvent(users, 'updated'), ({ row }) => {
      seen.push(`updated:${row.id}:${row.displayName}`);
    });

    const crud = tableCrud(database.db, events);
    const first = await crud.upsert(users, {
      values: { email: 'upsert@lyvely.test', displayName: 'First', passwordHash: 'orig-hash' },
      onConflict: { target: users.email, set: { displayName: 'First' } },
    });
    const second = await crud.upsert(users, {
      values: { email: 'upsert@lyvely.test', displayName: 'Second', passwordHash: 'ignored' },
      onConflict: { target: users.email, set: { displayName: 'Second' } },
    });
    const third = await crud.upsert(users, {
      values: { email: 'upsert@lyvely.test', displayName: 'Third', passwordHash: 'new-hash' },
      onConflict: { target: users.email },
    });

    expect(second.id).toBe(first.id);
    expect(second.displayName).toBe('Second');
    expect(second.passwordHash).toBe('orig-hash');
    expect(third.id).toBe(first.id);
    expect(third.displayName).toBe('Third');
    expect(third.passwordHash).toBe('new-hash');
    expect(seen).toEqual([
      `created:${first.id}:First`,
      `updated:${first.id}:Second`,
      `updated:${first.id}:Third`,
    ]);

    await expect(
      crud.upsert(follows, {
        values: { wid: first.id, uid: first.id },
        onConflict: { target: [follows.wid, follows.uid] },
      })
    ).rejects.toThrow('has no updatable columns');
  });

  it('emits exactly one created and one updated for concurrent upserts on the same key', async () => {
    const { events } = createEventBus();
    const actions: string[] = [];
    events.on(tableEvent(users, 'created'), ({ row }) => {
      if (row.email === 'upsert-race@lyvely.test') {
        actions.push(`created:${row.id}`);
      }
    });
    events.on(tableEvent(users, 'updated'), ({ row }) => {
      if (row.email === 'upsert-race@lyvely.test') {
        actions.push(`updated:${row.id}`);
      }
    });

    const [a, b] = await Promise.all([
      crudTransaction(database.db, events, ({ crud }) =>
        crud.upsert(users, {
          values: { email: 'upsert-race@lyvely.test', displayName: 'A', passwordHash: '-' },
          onConflict: { target: users.email, set: { displayName: 'A' } },
        })
      ),
      crudTransaction(database.db, events, ({ crud }) =>
        crud.upsert(users, {
          values: { email: 'upsert-race@lyvely.test', displayName: 'B', passwordHash: '-' },
          onConflict: { target: users.email, set: { displayName: 'B' } },
        })
      ),
    ]);

    expect(a.id).toBe(b.id);
    expect(actions.sort()).toEqual([`created:${a.id}`, `updated:${a.id}`]);
  });

  it('ignores conflicts on insert and emits created only for newly inserted rows', async () => {
    const { events } = createEventBus();
    const createdEmails: string[] = [];
    events.on(tableEvent(users, 'created'), ({ row }) => {
      createdEmails.push(row.email);
    });

    const crud = tableCrud(database.db, events);
    const first = await crud.insert(
      users,
      { email: 'ignore-1@lyvely.test', displayName: 'One', passwordHash: '-' },
      { ignoreConflicts: true }
    );
    const duplicate = await crud.insert(
      users,
      { email: 'ignore-1@lyvely.test', displayName: 'Dup', passwordHash: '-' },
      { ignoreConflicts: true }
    );
    const batch = await crud.insert(
      users,
      [
        { email: 'ignore-1@lyvely.test', displayName: 'DupBatch', passwordHash: '-' },
        { email: 'ignore-2@lyvely.test', displayName: 'Two', passwordHash: '-' },
      ],
      { ignoreConflicts: true }
    );

    expect(first?.email).toBe('ignore-1@lyvely.test');
    expect(duplicate).toBeUndefined();
    expect(batch.map((r) => r.email)).toEqual(['ignore-2@lyvely.test']);
    expect(createdEmails).toEqual(['ignore-1@lyvely.test', 'ignore-2@lyvely.test']);
  });

  it('keeps independent crudTransactions isolated from a surrounding rolled-back transaction', async () => {
    const secondDatabase = await createTestDatabase();
    try {
      await secondDatabase.migrate(migrationsFolder);
      const { events } = createEventBus();
      const callbackDbs: unknown[] = [];

      await expect(
        crudTransaction(database.db, events, async ({ afterCommit: outerAfterCommit }) => {
          outerAfterCommit(() => {
            callbackDbs.push('outer-should-not-run');
          });

          // Independent transaction on a different database commits with its own db and callbacks.
          await crudTransaction(secondDatabase.db, events, async ({ crud, afterCommit: ac }) => {
            await crud.insert(users, {
              email: 'independent-second@lyvely.test',
              displayName: 'SecondDb',
              passwordHash: '-',
            });
            ac((cbDb) => {
              callbackDbs.push(cbDb);
            });
          });

          throw new Error('outer rollback');
        })
      ).rejects.toThrow('outer rollback');

      expect(callbackDbs).toEqual([secondDatabase.db]);
    } finally {
      await secondDatabase.close();
    }
  });

  it('rejects crudTransaction and tableCrud inside an unmanaged Drizzle transaction', async () => {
    const { events } = createEventBus();
    const ran = vi.fn();

    await expect(
      database.db.transaction(async (rawTx) => {
        await crudTransaction(rawTx, events, async ({ afterCommit: ac }) => {
          ac(ran);
        });
      })
    ).rejects.toThrow('unmanaged Drizzle transaction');

    await expect(
      database.db.transaction(async (rawTx) => {
        tableCrud(rawTx, events);
      })
    ).rejects.toThrow('unmanaged Drizzle transaction');

    expect(ran).not.toHaveBeenCalled();
  });

  it('auto-populates createdBy, updatedBy, and deletedBy from currentActor() and respects explicit overrides', async () => {
    const auditItems = pgTable('audit_items', {
      ...baseColumns(),
      key: text('key').notNull().unique(),
      label: text('label').notNull(),
      ...auditColumns(),
      ...softDeleteColumns(),
      deletedBy: uuid('deleted_by').references(() => users.id, { onDelete: 'set null' }),
    });

    await database.db.execute(sql`
      CREATE TABLE audit_items (
        id uuid PRIMARY KEY,
        oid uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        key text NOT NULL UNIQUE,
        label text NOT NULL,
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
        deleted_at timestamptz,
        deleted_by uuid REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);

    const aliceRow = await crud.insert(users, {
      email: 'audit-alice@lyvely.test',
      displayName: 'Alice',
      passwordHash: '-',
    });
    const bobRow = await crud.insert(users, {
      email: 'audit-bob@lyvely.test',
      displayName: 'Bob',
      passwordHash: '-',
    });
    const alice: SessionUser = {
      id: aliceRow.id,
      email: aliceRow.email,
      displayName: aliceRow.displayName,
      role: 'user',
    };
    const bob: SessionUser = {
      id: bobRow.id,
      email: bobRow.email,
      displayName: bobRow.displayName,
      role: 'user',
    };

    // Insert with actor populates createdBy and leaves updatedBy null.
    const created = await runWithActor(alice, () =>
      crud.insert(auditItems, { key: 'a', label: 'initial' })
    );
    expect(created.createdBy).toBe(alice.id);
    expect(created.updatedBy).toBeNull();

    // Explicit override wins over ambient actor (including explicit null).
    const overridden = await runWithActor(alice, () =>
      crud.insert(auditItems, { key: 'b', label: 'override', createdBy: null })
    );
    expect(overridden.createdBy).toBeNull();

    // Update with actor sets updatedBy; system update (no actor) clears updatedBy to null.
    const updatedByBob = await runWithActor(bob, () =>
      crud.update(auditItems, created.id, { label: 'by-bob' })
    );
    expect(updatedByBob?.updatedBy).toBe(bob.id);

    const updatedBySystem = await crud.update(auditItems, created.id, { label: 'by-system' });
    expect(updatedBySystem?.updatedBy).toBeNull();

    // Explicit updatedBy override wins.
    const updatedExplicit = await runWithActor(alice, () =>
      crud.update(auditItems, created.id, { label: 'explicit', updatedBy: bob.id })
    );
    expect(updatedExplicit?.updatedBy).toBe(bob.id);

    // Upsert sets createdBy on insert and updatedBy on conflict without overwriting createdBy (even when `set` is omitted).
    const upsertedInsert = await runWithActor(alice, () =>
      crud.upsert(auditItems, {
        values: { key: 'u', label: 'v1' },
        onConflict: { target: auditItems.key },
      })
    );
    expect(upsertedInsert.createdBy).toBe(alice.id);
    expect(upsertedInsert.updatedBy).toBeNull();

    const upsertedUpdate = await runWithActor(bob, () =>
      crud.upsert(auditItems, {
        values: { key: 'u', label: 'v2' },
        onConflict: { target: auditItems.key },
      })
    );
    expect(upsertedUpdate.label).toBe('v2');
    expect(upsertedUpdate.createdBy).toBe(alice.id);
    expect(upsertedUpdate.updatedBy).toBe(bob.id);

    // softDelete sets deletedBy and updatedBy from currentActor, and respects explicit deletedBy.
    const softDeleted = await runWithActor(bob, () => crud.softDelete(auditItems, created.id));
    expect(softDeleted?.deletedBy).toBe(bob.id);
    expect(softDeleted?.updatedBy).toBe(bob.id);

    const explicitSoftDeleted = await runWithActor(alice, () =>
      crud.softDelete(auditItems, overridden.id, { deletedBy: bob.id })
    );
    expect(explicitSoftDeleted?.deletedBy).toBe(bob.id);
    expect(explicitSoftDeleted?.updatedBy).toBe(alice.id);
  });

  it('auto-populates NOT NULL createdBy from actor and throws a clear error when missing', async () => {
    const { events } = createEventBus();
    const crud = tableCrud(database.db, events);

    const authorRow = await crud.insert(users, {
      email: 'audit-content-author@lyvely.test',
      displayName: 'ContentAuthor',
      passwordHash: '-',
    });
    const author: SessionUser = {
      id: authorRow.id,
      email: authorRow.email,
      displayName: authorRow.displayName,
      role: 'user',
    };
    const workspace = await crud.insert(workspaces, {
      name: 'AuditContentWS',
      handle: 'audit-content-ws',
      type: 'user',
      visibility: 1,
      ownerId: author.id,
    });

    const created = await runWithActor(author, () =>
      crud.insert(content, {
        wid: workspace.id,
        type: 'message',
        visibility: 1,
        config: {},
        state: {},
      })
    );
    expect(created.createdBy).toBe(author.id);

    await expect(
      crud.insert(content, {
        wid: workspace.id,
        type: 'message',
        visibility: 1,
        config: {},
        state: {},
      })
    ).rejects.toThrow('Missing createdBy for content (no active actor)');
  });
});
