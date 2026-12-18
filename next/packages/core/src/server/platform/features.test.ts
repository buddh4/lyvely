import { describe, expect, it } from 'vitest';
import { defineFeature } from '@/shared';
import { defineModule } from '../modules/define-module';
import { resolveConfig, type LyvelyConfig } from './config';
import { LyvelyPlatform, type FeatureScope } from './platform';

const Beta = defineFeature({
  id: 'beta',
  moduleId: 'test',
  type: 'global',
  enabledByDefault: false,
});
const Polls = defineFeature({
  id: 'polls',
  moduleId: 'test',
  type: 'workspace',
  enabledByDefault: true,
});
const BetaPolls = defineFeature({
  id: 'polls.beta',
  moduleId: 'test',
  type: 'workspace',
  enabledByDefault: true,
  dependencies: [Polls.id, Beta.id],
});
const Premium = defineFeature({
  id: 'premium',
  moduleId: 'test',
  type: 'workspace',
  enabledByDefault: false,
  installable: false,
});

const testModule = defineModule({ id: 'test', features: [Beta, Polls, BetaPolls, Premium] });

function platform(features: LyvelyConfig['features'] = {}) {
  return new LyvelyPlatform(resolveConfig({ features }, {}), [testModule]);
}

const group = (features: Record<string, boolean> = {}): FeatureScope => ({
  type: 'group',
  settings: { features },
});
const user = (features: Record<string, boolean> = {}): FeatureScope => ({
  type: 'user',
  settings: { features },
});

describe('features', () => {
  it('enables global features by the configuration, and workspace features depending on them', () => {
    expect(platform().isFeatureEnabled(Beta)).toBe(false);
    expect(platform().isFeatureEnabled(BetaPolls, group())).toBe(false);

    const enabled = platform({ global: { enabled: ['beta'] } });
    expect(enabled.isFeatureEnabled(Beta)).toBe(true);
    expect(enabled.isFeatureEnabled(BetaPolls, group())).toBe(true);
    expect(enabled.isFeatureEnabled(BetaPolls, group({ polls: false }))).toBe(false);
  });

  it('turns workspace features off without a workspace', () => {
    expect(platform().isFeatureEnabled(Polls)).toBe(false);
  });

  it('changes the defaults of workspace features per workspace type', () => {
    const p = platform({
      workspaces: { default: { disabled: ['polls'] }, user: { enabled: ['polls'] } },
    });
    expect(p.isFeatureEnabled(Polls, group())).toBe(false);
    expect(p.isFeatureEnabled(Polls, user())).toBe(true);
    // Workspaces may still switch it.
    expect(p.isFeatureEnabled(Polls, group({ polls: true }))).toBe(true);
  });

  it('replaces the lists of default for a workspace type, unless they contain ^', () => {
    const replaced = platform({
      workspaces: {
        default: { nonInstallable: ['polls'] },
        group: { nonInstallable: ['premium'] },
      },
    });
    expect(replaced.isFeatureInstallable(Polls, 'group')).toBe(true);
    expect(replaced.isFeatureInstallable(Polls, 'user')).toBe(false);

    const extended = platform({
      workspaces: {
        default: { nonInstallable: ['polls'] },
        group: { nonInstallable: ['^', 'premium'] },
      },
    });
    expect(extended.isFeatureInstallable(Polls, 'group')).toBe(false);
  });

  it('ignores the setting of a workspace that may not switch a feature', () => {
    expect(platform().isFeatureInstallable(Premium, 'group')).toBe(false);
    expect(platform().isFeatureEnabled(Premium, group({ premium: true }))).toBe(false);

    const p = platform({
      workspaces: { group: { installable: ['premium'] }, user: { nonInstallable: ['polls'] } },
    });
    expect(p.isFeatureEnabled(Premium, group({ premium: true }))).toBe(true);
    expect(p.isFeatureEnabled(Polls, user({ polls: false }))).toBe(true);
  });

  it('fails on feature ids that are not of the right type', () => {
    expect(() => platform({ global: { disabled: ['polls'] } })).toThrow(
      'features.global.disabled: "polls" is not a global feature'
    );
    expect(() => platform({ workspaces: { default: { enabled: ['unknown'] } } })).toThrow(
      'is not a workspace feature'
    );
  });
});
