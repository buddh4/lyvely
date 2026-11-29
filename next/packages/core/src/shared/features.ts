/**
 * - `global`: on the whole platform; `config.features.global` can enable or disable it
 * - `workspace`: per workspace; `config.features.workspaces` changes its defaults, and workspaces can switch it
 */
export type FeatureType = 'global' | 'workspace';

export interface FeatureOf<T extends FeatureType> {
  /** Unique id, prefixed with the module id for sub-features, e.g. `polls` or `polls.anonymous`. */
  id: string;
  moduleId: string;
  type: T;
  /** Translatable title and description for the feature settings. */
  title?: string;
  description?: string;
  enabledByDefault: boolean;
  /** Whether workspaces may enable or disable it. Defaults to `true`; `config.features.workspaces` can change it. */
  installable?: boolean;
  /** Feature ids that must be enabled as well. */
  dependencies?: string[];
}

/** A feature switch of any type, or of the given type. */
export type Feature<T extends FeatureType = FeatureType> = { [K in T]: FeatureOf<K> }[T];

export type GlobalFeature = Feature<'global'>;
export type WorkspaceFeature = Feature<'workspace'>;

export function defineFeature<const T extends FeatureType>(feature: FeatureOf<T>): Feature<T> {
  return feature as Feature<T>;
}
