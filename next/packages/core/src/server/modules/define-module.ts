import type { z } from 'zod';
import type { ContentTypeDefinition, Feature, GlobalPermission, Permission } from '@/shared';
import type { LiveEntityDefinition } from '../live/live-entity';
import type { LyvelyPlatform } from '../platform/platform';
import type { Policy } from '../platform/policies';

/**
 * A server module. Core features and third-party modules use the same contract.
 */
export interface LyvelyModule<
  TId extends string = string,
  TRouter extends Record<string, unknown> = Record<string, unknown>,
  TConfig extends z.ZodType = z.ZodType,
> {
  /** Unique id. Also the namespace of the module's procedures: `/rpc/<id>/*`. */
  id: TId;
  router?: TRouter;
  /** Content types; their permissions and features are registered automatically. */
  contentTypes?: ContentTypeDefinition[];
  permissions?: Permission[];
  /** Permissions outside of workspaces, see `requireGlobalPermission`. */
  globalPermissions?: GlobalPermission[];
  features?: Feature[];
  policies?: Policy<any>[];
  /** Tables clients can watch through `live.sync`; see `defineLiveEntity`. */
  liveEntities?: LiveEntityDefinition[];
  /** Schema of the module's entry in `config.modules`. Use defaults so the entry can be omitted. */
  config?: TConfig;
  /** Absolute path of the module's drizzle migrations folder, see `findMigrations`. */
  migrations?: string;
  /** Runs once on start, after migrations, e.g. to subscribe to events. */
  setup?(platform: LyvelyPlatform): void | Promise<void>;
}

export type AnyLyvelyModule = LyvelyModule<string, Record<string, unknown>, z.ZodType>;

export function defineModule<
  const TId extends string,
  TRouter extends Record<string, unknown> = {},
  TConfig extends z.ZodType = z.ZodType<{}>,
>(module: LyvelyModule<TId, TRouter, TConfig>) {
  return module;
}

export type ModuleRouters<TModules extends readonly AnyLyvelyModule[]> = {
  [M in TModules[number] as M['id']]: NonNullable<M['router']>;
};

/** Mounts each module's router under its id. Fails on duplicate ids or content types, or reserved ids. */
export function mountModules<const TModules extends readonly AnyLyvelyModule[]>(
  modules: TModules,
  reserved: readonly string[] = []
): ModuleRouters<TModules> {
  const routers: Record<string, unknown> = {};
  const ids = new Set<string>(reserved);
  const contentTypes = new Set<string>();

  for (const module of modules) {
    if (ids.has(module.id)) throw new Error(`Module id "${module.id}" is already in use`);
    ids.add(module.id);
    if (module.router) {
      routers[module.id] = module.router;
    }

    for (const { type } of module.contentTypes ?? []) {
      if (contentTypes.has(type)) throw new Error(`Duplicate content type "${type}"`);
      contentTypes.add(type);
    }
  }

  return routers as ModuleRouters<TModules>;
}
