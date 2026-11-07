import { createLyvelyServer, type Database } from '@lyvely/core/server';
import { messagesModule } from '@lyvely/messages/server';
import type { ServerEnv } from './config';

/** The Lyvely distribution: core plus the modules maintained in this repository. */
export function createApp(env: ServerEnv, database?: Database) {
  const db = database ?? env.databaseUrl;
  if (!db) throw new Error('DATABASE_URL is not set, see apps/server/.env.example');

  return createLyvelyServer({ modules: [messagesModule], config: env.lyvely, database: db, staticRoot: env.staticRoot });
}

/** Import as a type in clients to get typed procedures of the whole distribution. */
export type AppRouter = ReturnType<typeof createApp>['router'];
