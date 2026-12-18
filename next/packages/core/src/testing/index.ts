import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import { createDatabase, type Database, type Db } from '../server/db/database';

/**
 * A fresh database for one test run.
 *
 * With `TEST_DATABASE_URL` set, creates a throwaway database on that PostgreSQL server and drops it on close.
 * Without it, uses in-process PGlite: no setup needed, but it can't reproduce concurrency or locking behaviour.
 */
export async function createTestDatabase(url = process.env.TEST_DATABASE_URL): Promise<Database> {
  return url ? createThrowawayDatabase(url) : createPgliteDatabase();
}

function createPgliteDatabase(): Database {
  const client = new PGlite();
  const db = drizzle({ client });
  return {
    db: db as unknown as Db,
    listen: async (channel, onPayload) => {
      const channels = typeof channel === 'string' ? [channel] : [...new Set(channel)];
      const stops: Array<() => Promise<void>> = [];
      try {
        for (const name of channels) {
          stops.push(await client.listen(name, onPayload));
        }
      } catch (error) {
        for (const stop of stops) {
          await stop();
        }
        throw error;
      }
      return async () => {
        for (const stop of stops) await stop();
      };
    },
    migrate: (migrationsFolder, options) =>
      migrate(db, { migrationsFolder, migrationsTable: options?.table }),
    close: () => client.close(),
  };
}

async function createThrowawayDatabase(url: string): Promise<Database> {
  const name = `lyvely_test_${randomBytes(6).toString('hex')}`;
  await withAdminClient(url, (admin) => admin.query(`CREATE DATABASE ${name}`));

  const testUrl = new URL(url);
  testUrl.pathname = `/${name}`;
  const database = createDatabase(testUrl.toString());

  return {
    ...database,
    async close() {
      await database.close();
      await withAdminClient(url, (admin) =>
        admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      );
    },
  };
}

async function withAdminClient(url: string, run: (client: pg.Client) => Promise<unknown>) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}
