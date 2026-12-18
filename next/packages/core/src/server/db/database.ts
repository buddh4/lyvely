import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { listenPostgres, type DatabaseNotifications } from './notifications';

export type Db = PgDatabase<PgQueryResultHKT>;

export interface MigrateOptions {
  /** Table recording applied migrations. Each module uses its own, so modules can be added at any time. */
  table?: string;
}

export interface Database extends DatabaseNotifications {
  db: Db;
  migrate(migrationsFolder: string, options?: MigrateOptions): Promise<void>;
  close(): Promise<void>;
}

/** Connects to PostgreSQL, e.g. `postgres://lyvely:lyvely@localhost:5432/lyvely`. */
export function createDatabase(url: string): Database {
  const pool = new pg.Pool({ connectionString: url });
  const db = drizzle({ client: pool });
  return {
    db: db as unknown as Db,
    listen: (channel, onPayload, onReconnect) =>
      listenPostgres(url, channel, onPayload, onReconnect),
    migrate: (migrationsFolder, options) =>
      migrate(db, { migrationsFolder, migrationsTable: options?.table }),
    close: () => pool.end(),
  };
}
