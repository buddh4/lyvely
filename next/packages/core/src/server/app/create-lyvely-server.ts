import type { AddressInfo } from 'node:net';
import { createDatabase, type Database } from '../db/database';
import { migrationsTable } from '../db/migrations';
import { mountModules, type AnyLyvelyModule, type ModuleRouters } from '../modules/define-module';
import { resolveConfig, type LyvelyConfig } from '../platform/config';
import { LyvelyPlatform } from '../platform/platform';
import type { PolicyOverride } from '../platform/policies';
import { watchContentChanges } from '../live/content-changes';
import { coreModule } from './core.module';
import { coreRouter } from './core.router';
import { createHttpServer } from './create-server';

export interface LyvelyServerOptions<TModules extends readonly AnyLyvelyModule[]> {
  /** Feature modules, in dependency order. Core is always included. */
  modules: TModules;
  config: LyvelyConfig;
  /** A PostgreSQL URL, or an existing database (tests pass their own). */
  database: string | Database;
  /** Replacements for registered policies. */
  policies?: PolicyOverride[];
}

export type LyvelyRouter<TModules extends readonly AnyLyvelyModule[]> = typeof coreRouter & ModuleRouters<TModules>;

/**
 * Composes core and modules into one server. Projects call this with their own module list:
 *
 * ```ts
 * const lyvely = createLyvelyServer({ modules: [messagesModule, pollsModule], config, database });
 * export type AppRouter = typeof lyvely.router;
 * await lyvely.start({ port: 8080 });
 * ```
 *
 * Invalid configuration, duplicate ids and module config errors fail here, before anything starts.
 */
export function createLyvelyServer<const TModules extends readonly AnyLyvelyModule[]>(
  options: LyvelyServerOptions<TModules>
) {
  const router: LyvelyRouter<TModules> = {
    ...coreRouter,
    ...mountModules(options.modules, [coreModule.id, ...Object.keys(coreRouter)]),
  };
  const modules: AnyLyvelyModule[] = [coreModule, ...options.modules];
  const platform = new LyvelyPlatform(resolveConfig(options.config), modules, options.policies);

  return {
    router,
    platform,

    /** Applies migrations of core and every module, runs module setup hooks and starts listening. */
    async start({ port = 8080, host }: { port?: number; host?: string } = {}) {
      const database = typeof options.database === 'string' ? createDatabase(options.database) : options.database;
      let stopWatching: (() => Promise<void>) | undefined;
      try {
        for (const module of modules) {
          if (module.migrations) await database.migrate(module.migrations, { table: migrationsTable(module.id) });
        }
        stopWatching = await watchContentChanges(database, platform.live);
        for (const module of modules) await module.setup?.(platform);
      } catch (error) {
        await stopWatching?.();
        await database.close();
        throw error;
      }

      const http = createHttpServer({ router, db: database.db, platform });
      let address: AddressInfo;
      try {
        address = await http.listen(port, host);
      } catch (error) {
        await stopWatching?.();
        await database.close();
        throw error;
      }

      return {
        address,
        platform,
        db: database.db,
        async stop() {
          await http.close();
          await stopWatching?.();
          await database.close();
        },
      };
    },
  };
}

export type LyvelyServer<TModules extends readonly AnyLyvelyModule[] = AnyLyvelyModule[]> = ReturnType<
  typeof createLyvelyServer<TModules>
>;
