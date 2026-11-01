/** A feature switch, enabled or disabled per workspace. */
export interface Feature {
  /** Unique id, prefixed with the module id for sub-features, e.g. `polls` or `polls.anonymous`. */
  id: string;
  moduleId: string;
  /** Translatable title and description for the feature settings. */
  title?: string;
  description?: string;
  enabledByDefault: boolean;
  /** Whether workspaces may switch it. Defaults to `true`. */
  configurable?: boolean;
  /** Feature ids that must be enabled as well. */
  dependencies?: string[];
}

export function defineFeature(feature: Feature): Feature {
  return feature;
}
