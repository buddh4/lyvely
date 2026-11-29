import { z } from 'zod';
import { LiveBus } from '../live/live.bus';
import { LiveSync } from '../live/live-sync';
import type { AnyLyvelyModule, LyvelyModule } from '../modules/define-module';
import type { WorkspaceSettings } from '../workspaces/workspaces.tables';
import {
  hasPermissionRole,
  isGrantable,
  type Feature,
  type Permission,
  type PermissionRole,
  type PermissionType,
} from '@/shared';
import type { ResolvedConfig } from './config';
import { Mailer, type MailTransport } from '../mail/mailer';
import { LocalFileStorage, type FileStorage } from '../storage/file-storage';
import { EventBus } from './events';
import type { Policy, PolicyOverride } from './policies';

/**
 * Registries and services shared by all modules, available in every procedure as `context.platform`.
 */
export class LyvelyPlatform {
  readonly events = new EventBus();
  readonly live = new LiveBus();
  /** Entity subscriptions of connected clients. */
  readonly liveSync = new LiveSync();
  readonly mail: Mailer;
  readonly storage: FileStorage;
  readonly modules: readonly AnyLyvelyModule[];

  private readonly permissions = new Map<string, Permission>();
  private readonly features = new Map<string, Feature>();
  private readonly policyChecks = new Map<string, Policy<any>['check']>();
  private readonly moduleConfigs = new Map<string, unknown>();

  constructor(
    readonly config: ResolvedConfig,
    modules: readonly AnyLyvelyModule[],
    policyOverrides: readonly PolicyOverride[] = [],
    mailTransport?: MailTransport,
    storage?: FileStorage
  ) {
    this.mail = new Mailer(config.mail, mailTransport);
    this.storage = storage ?? new LocalFileStorage(config.storage.dir);
    this.modules = modules;
    const errors: string[] = [];

    for (const module of modules) {
      const permissions = [...(module.permissions ?? []), ...(module.contentTypes ?? []).map((t) => t.permissions.create)];
      for (const permission of permissions) {
        register(this.permissions, permission, 'permission');
      }

      const features = [...(module.features ?? []), ...(module.contentTypes ?? []).flatMap((t) => t.feature ?? [])];
      for (const feature of features) {
        register(this.features, feature, 'feature');
      }

      for (const entity of module.liveEntities ?? []) {
        this.liveSync.register(entity);
      }

      for (const policy of module.policies ?? []) {
        this.policyChecks.set(policy.id, policy.check);
      }

      const result = (module.config ?? z.object({})).safeParse(config.modules[module.id] ?? {});
      if (result.success) {
        this.moduleConfigs.set(module.id, result.data);
      } else {
        errors.push(`modules.${module.id}:\n${z.prettifyError(result.error)}`);
      }
    }

    for (const override of policyOverrides) {
      this.policyChecks.set(override.id, override.check);
    }
    for (const [id, role] of Object.entries(config.globalPermissions)) {
      const permission = this.permissions.get(id);
      if (permission?.type !== 'global') {
        errors.push(`globalPermissions.${id}: not a global permission of an installed module`);
      } else if (!isGrantable(permission, role)) {
        errors.push(`globalPermissions.${id}: can't be granted to ${role}`);
      }
    }
    if (errors.length) throw new Error(`Invalid configuration:\n${errors.join('\n')}`);
  }

  getPermission(id: string): Permission | undefined {
    return this.permissions.get(id);
  }

  /** Registered permissions, optionally of one type only. */
  listPermissions<T extends PermissionType>(type?: T): Permission<T>[] {
    const permissions = [...this.permissions.values()];
    return (type ? permissions.filter((permission) => permission.type === type) : permissions) as Permission<T>[];
  }

  /**
   * The least privileged role granted `permission`: for global permissions from `config.globalPermissions`, for
   * workspace and content permissions from the settings of the workspace, and otherwise its default.
   */
  permissionRole<T extends PermissionType>(permission: Permission<T>, settings?: WorkspaceSettings): PermissionRole<T> {
    const p = permission as Permission;
    const configured = p.type === 'global' ? this.config.globalPermissions[p.id] : settings?.permissions?.[p.id];
    return (configured && isGrantable(p, configured) ? configured : p.default) as PermissionRole<T>;
  }

  /** Whether `role`, a role of the permission's type, has `permission`. Use `can` in procedures. */
  hasPermission<T extends PermissionType>(
    permission: Permission<T>,
    role: PermissionRole<T>,
    settings?: WorkspaceSettings
  ): boolean {
    return hasPermissionRole(permission.type, role, this.permissionRole(permission, settings));
  }

  getFeature(id: string): Feature | undefined {
    return this.features.get(id);
  }

  listFeatures(): Feature[] {
    return [...this.features.values()];
  }

  /** Whether a feature and all features it depends on are enabled in a workspace. */
  isFeatureEnabled(settings: WorkspaceSettings, feature: Feature, visited = new Set<string>()): boolean {
    if (visited.has(feature.id)) return true;
    visited.add(feature.id);

    const enabled = settings.features?.[feature.id] ?? feature.enabledByDefault;
    return (
      enabled &&
      (feature.dependencies ?? []).every((id) => {
        const dependency = this.features.get(id);
        return dependency ? this.isFeatureEnabled(settings, dependency, visited) : false;
      })
    );
  }

  /** Runs a policy, or the check a project registered for it with `overridePolicy`. */
  async checkPolicy<TContext>(policy: Policy<TContext>, context: TContext): Promise<boolean> {
    const check = this.policyChecks.get(policy.id) ?? policy.check;
    return check(context);
  }

  /** The validated configuration of a module, with its schema defaults applied. */
  moduleConfig<TConfig extends z.ZodType>(module: LyvelyModule<string, any, TConfig>): z.output<TConfig> {
    if (!this.moduleConfigs.has(module.id)) throw new Error(`Module "${module.id}" is not installed`);
    return this.moduleConfigs.get(module.id) as z.output<TConfig>;
  }
}

function register<T extends { id: string }>(registry: Map<string, T>, entry: T, kind: string) {
  const existing = registry.get(entry.id);
  if (existing && existing !== entry) throw new Error(`Duplicate ${kind} id "${entry.id}"`);
  registry.set(entry.id, entry);
}
