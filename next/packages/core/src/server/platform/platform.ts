import { SessionConnections } from '../auth/session-connections';
import { z } from 'zod';
import { LiveBus } from '../live/live.bus';
import { LiveSync } from '../live/live-sync';
import type { AnyLyvelyModule, LyvelyModule } from '../modules/define-module';
import type { WorkspaceSettings, WorkspaceType } from '../workspaces/workspaces.tables';
import {
  hasPermissionRole,
  isGrantable,
  type Feature,
  type FeatureType,
  type WorkspaceFeature,
  type Permission,
  type PermissionRole,
  type PermissionType,
} from '@/shared';
import type { ResolvedConfig, WorkspaceFeatureConfig } from './config';
import { Mailer, type MailTransport } from '../mail/mailer';
import { LocalFileStorage, type FileStorage } from '../storage/file-storage';
import { EventBus } from './events';
import { createLogger, type Logger } from './logger';
import { TokenService } from '../auth/tokens';
import type { Policy, PolicyOverride } from './policies';

/** Roles of content permissions set on one content, by permission id. */
export interface ContentPermissionOverrides {
  permissions?: Record<string, string> | null;
}

/** What feature checks need of a workspace. */
export interface FeatureScope {
  type: WorkspaceType;
  settings: WorkspaceSettings;
}

type FeatureLists = { [K in keyof WorkspaceFeatureConfig]-?: Set<string> };

const WORKSPACE_TYPES: WorkspaceType[] = ['user', 'group', 'organization'];
const FEATURE_LISTS = ['enabled', 'disabled', 'installable', 'nonInstallable'] as const;
const FEATURE_LIST_OPPOSITES = [
  ['enabled', 'disabled'],
  ['disabled', 'enabled'],
  ['installable', 'nonInstallable'],
  ['nonInstallable', 'installable'],
] as const;

/**
 * Registries and services shared by all modules, available in every procedure as `context.platform`.
 */
export class LyvelyPlatform {
  readonly log: Logger;
  /** Signs and verifies tokens for one purpose, e.g. links in mails. */
  readonly tokens: TokenService;
  readonly events: EventBus;
  readonly live = new LiveBus();
  readonly sessionConnections: SessionConnections;
  /** Entity subscriptions of connected clients. */
  readonly liveSync: LiveSync;
  readonly mail: Mailer;
  readonly storage: FileStorage;
  readonly modules: readonly AnyLyvelyModule[];

  private readonly permissions = new Map<string, Permission>();
  private readonly features = new Map<string, Feature>();
  private readonly policyChecks = new Map<string, Policy<any>['check']>();
  private readonly moduleConfigs = new Map<string, unknown>();
  /** `config.features.workspaces` merged per workspace type. */
  private readonly workspaceFeatureLists: Record<WorkspaceType, FeatureLists>;

  constructor(
    readonly config: ResolvedConfig,
    modules: readonly AnyLyvelyModule[],
    policyOverrides: readonly PolicyOverride[] = [],
    mailTransport?: MailTransport,
    storage?: FileStorage,
    logger?: Logger
  ) {
    this.log = logger ?? createLogger(config.log);
    this.sessionConnections = new SessionConnections(this.log);
    this.tokens = new TokenService(config.auth.jwtSecret);
    this.events = new EventBus(this.log);
    this.liveSync = new LiveSync(this.log);
    this.mail = new Mailer(config.mail, mailTransport);
    this.storage = storage ?? new LocalFileStorage(config.storage.dir);
    this.modules = modules;
    const errors: string[] = [];

    for (const module of modules) {
      const permissions = [
        ...(module.permissions ?? []),
        ...(module.contentTypes ?? []).map((t) => t.permissions.create),
      ];
      for (const permission of permissions) {
        register(this.permissions, permission, 'permission');
      }

      const features = [
        ...(module.features ?? []),
        ...(module.contentTypes ?? []).flatMap((t) => t.feature ?? []),
      ];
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
    this.workspaceFeatureLists = mergeWorkspaceFeatureLists(config.features.workspaces);
    errors.push(...this.validateFeatureConfig());
    for (const [id, role] of Object.entries(config.permissions)) {
      const permission = this.permissions.get(id);
      if (!permission) {
        errors.push(`permissions.${id}: not a permission of an installed module`);
      } else if (!isGrantable(permission, role)) {
        errors.push(`permissions.${id}: can't be granted to ${role}`);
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
    return (
      type ? permissions.filter((permission) => permission.type === type) : permissions
    ) as Permission<T>[];
  }

  /**
   * The least privileged role granted `permission`, from the first of these that grants it to a valid role: the
   * overrides of a content, for content permissions; the workspace settings, for workspace and content permissions;
   * `config.permissions`; and the permission's default.
   */
  permissionRole<T extends PermissionType>(
    permission: Permission<T>,
    settings?: WorkspaceSettings,
    content?: ContentPermissionOverrides
  ): PermissionRole<T> {
    const p = permission as Permission;
    const configured = [
      p.type === 'content' ? content?.permissions?.[p.id] : undefined,
      p.type === 'global' ? undefined : settings?.permissions?.[p.id],
      this.config.permissions[p.id],
    ].find((role) => role && isGrantable(p, role));
    return (configured ?? p.default) as PermissionRole<T>;
  }

  /** Whether `role`, a role of the permission's type, has `permission`. Use `can` in procedures. */
  hasPermission<T extends PermissionType>(
    permission: Permission<T>,
    role: PermissionRole<T>,
    settings?: WorkspaceSettings,
    content?: ContentPermissionOverrides
  ): boolean {
    return hasPermissionRole(
      permission.type,
      role,
      this.permissionRole(permission, settings, content)
    );
  }

  getFeature(id: string): Feature | undefined {
    return this.features.get(id);
  }

  /** Registered features, optionally of one type only. */
  listFeatures<T extends FeatureType>(type?: T): Feature<T>[] {
    const features = [...this.features.values()];
    return (type ? features.filter((feature) => feature.type === type) : features) as Feature<T>[];
  }

  /** Whether workspaces of a type may enable or disable a feature, by `config.features.workspaces` and its definition. */
  isFeatureInstallable(feature: WorkspaceFeature, type: WorkspaceType): boolean {
    const lists = this.workspaceFeatureLists[type];
    if (lists.nonInstallable.has(feature.id)) return false;
    if (lists.installable.has(feature.id)) return true;
    return feature.installable ?? true;
  }

  /**
   * Whether a feature is switched on, regardless of its dependencies: by the workspace's setting if it may switch it,
   * then by the configuration, then by `enabledByDefault`. Workspace features are off without a workspace.
   */
  featureState(feature: Feature, workspace?: FeatureScope): boolean {
    if (feature.type === 'global') {
      const { enabled, disabled } = this.config.features.global;
      if (disabled?.includes(feature.id)) return false;
      if (enabled?.includes(feature.id)) return true;
      return feature.enabledByDefault;
    }

    if (!workspace) return false;
    const configured = workspace.settings.features?.[feature.id];
    if (configured !== undefined && this.isFeatureInstallable(feature, workspace.type)) {
      return configured;
    }
    const lists = this.workspaceFeatureLists[workspace.type];
    if (lists.disabled.has(feature.id)) return false;
    if (lists.enabled.has(feature.id)) return true;
    return feature.enabledByDefault;
  }

  /** Whether a feature and all features it depends on are switched on, see `featureState`. */
  isFeatureEnabled(
    feature: Feature,
    workspace?: FeatureScope,
    visited = new Set<string>()
  ): boolean {
    if (visited.has(feature.id)) return true;
    visited.add(feature.id);

    return (
      this.featureState(feature, workspace) &&
      (feature.dependencies ?? []).every((id) => {
        const dependency = this.features.get(id);
        return dependency ? this.isFeatureEnabled(dependency, workspace, visited) : false;
      })
    );
  }

  private validateFeatureConfig(): string[] {
    const errors: string[] = [];
    const check = (path: string, ids: Iterable<string> | undefined, type: FeatureType) => {
      for (const id of ids ?? []) {
        if (id !== '^' && this.features.get(id)?.type !== type) {
          errors.push(`${path}: "${id}" is not a ${type} feature of an installed module`);
        }
      }
    };

    const { global, workspaces } = this.config.features;
    check('features.global.enabled', global.enabled, 'global');
    check('features.global.disabled', global.disabled, 'global');
    for (const [scope, lists] of Object.entries(workspaces)) {
      for (const key of FEATURE_LISTS) {
        check(`features.workspaces.${scope}.${key}`, lists[key], 'workspace');
      }
    }
    return errors;
  }

  /** Runs a policy, or the check a project registered for it with `overridePolicy`. */
  async checkPolicy<TContext>(policy: Policy<TContext>, context: TContext): Promise<boolean> {
    const check = this.policyChecks.get(policy.id) ?? policy.check;
    return check(context);
  }

  /** The validated configuration of a module, with its schema defaults applied. */
  moduleConfig<TConfig extends z.ZodType>(
    module: LyvelyModule<string, any, TConfig>
  ): z.output<TConfig> {
    if (!this.moduleConfigs.has(module.id)) {
      throw new Error(`Module "${module.id}" is not installed`);
    }
    return this.moduleConfigs.get(module.id) as z.output<TConfig>;
  }
}

function register<T extends { id: string }>(registry: Map<string, T>, entry: T, kind: string) {
  const existing = registry.get(entry.id);
  if (existing && existing !== entry) throw new Error(`Duplicate ${kind} id "${entry.id}"`);
  registry.set(entry.id, entry);
}

/**
 * Merges `default` into each workspace type: a type's list replaces the default one, unless it contains `^`. A feature
 * a type lists as enabled or installable is no longer disabled or non-installable by `default`, and vice versa.
 */
function mergeWorkspaceFeatureLists(
  config: Record<'default' | WorkspaceType, WorkspaceFeatureConfig>
): Record<WorkspaceType, FeatureLists> {
  const result = {} as Record<WorkspaceType, FeatureLists>;
  for (const type of WORKSPACE_TYPES) {
    const lists = {} as FeatureLists;
    for (const key of FEATURE_LISTS) {
      const own = config[type][key];
      const merged = !own
        ? (config.default[key] ?? [])
        : own.includes('^')
          ? [...(config.default[key] ?? []), ...own]
          : own;
      lists[key] = new Set(merged.filter((id) => id !== '^'));
    }
    for (const [key, opposite] of FEATURE_LIST_OPPOSITES) {
      for (const id of config[type][key] ?? []) {
        if (!config[type][opposite]?.includes(id)) lists[opposite].delete(id);
      }
    }
    result[type] = lists;
  }
  return result;
}
