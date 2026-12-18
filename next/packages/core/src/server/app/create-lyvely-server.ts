import { watchSessions } from '../auth/session-connections';
import { createDatabase, type Database } from '../db/database';
import { migrationsTable } from '../db/migrations';
import type { MailTransport } from '../mail/mailer';
import type { Logger } from '../platform/logger';
import type { FileStorage } from '../storage/file-storage';
import { mountModules, type AnyLyvelyModule, type ModuleRouters } from '../modules/define-module';
import { resolveConfig, type LyvelyConfig, type LyvelyEnv } from '../platform/config';
import { LyvelyPlatform } from '../platform/platform';
import type { PolicyOverride } from '../platform/policies';
import { watchEntityChanges } from '../live/entity-changes';
import { promoteAdmins } from '../users/users.service';
import { coreModule } from './core.module';
import { coreRouter } from './core.router';
import { createRpcServer } from './create-rpc-server';

export interface LyvelyServerOptions<TModules extends readonly AnyLyvelyModule[]> {
  /** Feature modules, in dependency order. Core is always included. */
  modules: TModules;
  /** Overrides the defaults and the environment. */
  config?: LyvelyConfig;
  /** A PostgreSQL URL, or an existing database (tests pass their own). Defaults to `DATABASE_URL`. */
  database?: string | Database;
  /** Replacements for registered policies. */
  policies?: PolicyOverride[];
  /** Folder of a built web app to serve next to the API. Defaults to `LYVELY_STATIC_ROOT`. */
  staticRoot?: string;
  /** Delivers mails instead of `config.mail.url`, e.g. through a provider's API. */
  mailTransport?: MailTransport;
  /** Stores uploaded files instead of `config.storage.dir`, e.g. in object storage. */
  storage?: FileStorage;
  /** A pino logger to use instead of one created from `config.log`. */
  logger?: Logger;
  /** The environment to read from. Defaults to `process.env`. */
  env?: LyvelyEnv;
}

export type LyvelyRouter<TModules extends readonly AnyLyvelyModule[]> = typeof coreRouter &
  ModuleRouters<TModules>;

export function createLyvelyServer<const TModules extends readonly AnyLyvelyModule[]>(
  options: LyvelyServerOptions<TModules>
) {
  const env = options.env ?? process.env;
  const databaseSource = options.database ?? env.DATABASE_URL;
  if (!databaseSource) throw new Error('Set DATABASE_URL or the database option');
  const staticRoot = options.staticRoot ?? env.LYVELY_STATIC_ROOT;

  const router: LyvelyRouter<TModules> = {
    ...coreRouter,
    ...mountModules(options.modules, [coreModule.id, ...Object.keys(coreRouter)]),
  };
  const modules: AnyLyvelyModule[] = [coreModule, ...options.modules];
  const platform = new LyvelyPlatform(
    resolveConfig(options.config, env),
    modules,
    options.policies,
    options.mailTransport,
    options.storage,
    options.logger
  );
  return {
    router,
    platform,
    async start({ port = Number(env.PORT ?? 8080), host }: { port?: number; host?: string } = {}) {
      const database =
        typeof databaseSource === 'string' ? createDatabase(databaseSource) : databaseSource;
      let stopWatching: (() => Promise<void>) | undefined;
      let stopSessions: (() => Promise<void>) | undefined;
      let server: ReturnType<typeof createRpcServer> | undefined;
      const stop = async () => {
        await server?.close();
        await stopWatching?.();
        await stopSessions?.();
        await database.close();
      };
      try {
        for (const module of modules) {
          if (module.migrations) {
            await database.migrate(module.migrations, { table: migrationsTable(module.id) });
          }
        }
        await promoteAdmins(database.db, platform.config.admins);
        stopWatching = await watchEntityChanges(database, platform.liveSync);
        stopSessions = await watchSessions(database, platform.sessionConnections, platform.log);
        for (const module of modules) {
          await module.setup?.(platform);
        }
        server = createRpcServer({ router, db: database.db, platform, staticRoot });
        return {
          address: await server.listen(port, host),
          platform,
          db: database.db,
          stop,
        };
      } catch (error) {
        stop().catch((e) => platform.log.error({ err: e }, 'Stopping after a failed start failed'));
        throw error;
      }
    },
  };
}

export type LyvelyServer<TModules extends readonly AnyLyvelyModule[] = AnyLyvelyModule[]> =
  ReturnType<typeof createLyvelyServer<TModules>>;
