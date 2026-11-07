import { createDatabase, type Database } from '../db/database';
import { migrationsTable } from '../db/migrations';
import { mountModules, type AnyLyvelyModule, type ModuleRouters } from '../modules/define-module';
import { resolveConfig, type LyvelyConfig } from '../platform/config';
import { LyvelyPlatform } from '../platform/platform';
import type { PolicyOverride } from '../platform/policies';
import { watchEntityChanges } from '../live/entity-changes';
import { coreModule } from './core.module';
import { coreRouter } from './core.router';
import { createRpcServer } from './create-rpc-server';

export interface LyvelyServerOptions<TModules extends readonly AnyLyvelyModule[]> {
  /** Feature modules, in dependency order. Core is always included. */
  modules: TModules;
  config: LyvelyConfig;
  /** A PostgreSQL URL, or an existing database (tests pass their own). */
  database: string | Database;
  /** Replacements for registered policies. */
  policies?: PolicyOverride[];
  /** Folder of a built web app to serve next to the API. */
  staticRoot?: string;
}

export type LyvelyRouter<TModules extends readonly AnyLyvelyModule[]> = typeof coreRouter & ModuleRouters<TModules>;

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
    async start({ port = 8080, host }: { port?: number; host?: string } = {}) {
      const database = typeof options.database === 'string' ? createDatabase(options.database) : options.database;
      let stopWatching: (() => Promise<void>) | undefined;
      let server: ReturnType<typeof createRpcServer> | undefined;
      const stop = async () => {
        await server?.close();
        await stopWatching?.();
        await database.close();
      }
      try {
        for (const module of modules) {
          if (module.migrations) {
            await database.migrate(module.migrations, { table: migrationsTable(module.id) });
          }
        }
        stopWatching = await watchEntityChanges(database, platform.liveSync);
        for (const module of modules) {
          await module.setup?.(platform);
        }
        server = createRpcServer({ router, db: database.db, platform, staticRoot: options.staticRoot });
        return {
          address: await server.listen(port, host),
          platform,
          db: database.db,
          stop
        };
      } catch (error) {
        stop().catch(e => console.error(e));
        throw error;
      }
    },
  };
}

export type LyvelyServer<TModules extends readonly AnyLyvelyModule[] = AnyLyvelyModule[]> = ReturnType<
  typeof createLyvelyServer<TModules>
>;
