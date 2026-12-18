import { z } from 'zod';
import type { ContentModel } from './content';
import type { WorkspaceRole } from './roles';

export type FilterValue = string | number | boolean | null;

/** OR between clauses, AND between fields. Arrays mean IN; [] matches nothing; [{}] matches everything. */
export type EntityDNF<TField extends string = string> = ReadonlyArray<
  Partial<Record<TField, FilterValue | readonly FilterValue[]>>
>;

/** Evaluates a filter like the server's SQL does, on a row keyed by column property. */
export function matchesDNF(fields: Readonly<Record<string, unknown>>, filter: EntityDNF): boolean {
  return filter.some((clause) =>
    Object.entries(clause).every(([field, value]) => {
      const values: readonly unknown[] = Array.isArray(value) ? value : [value];
      return values.includes(fields[field] ?? null);
    })
  );
}

export interface LiveWorkspaceModel {
  id: string;
  name: string;
  handle: string;
  type: 'user' | 'group' | 'organization';
  /** The organization the workspace belongs to, if any. */
  organizationId: string | null;
  visibility: WorkspaceRole;
  role: WorkspaceRole;
  score: number;
  features: string[];
  /** Ids of the workspace permissions the viewer has, including those granted to their groups. */
  permissions: string[];
  /** Ids of the viewer's member groups in the workspace. */
  groupIds: string[];
  /** Member groups that content permissions are granted to besides their role, by permission id. */
  contentPermissionGroups: Record<string, string[]>;
}

/** A member group of a workspace; its members are `LiveMemberGroupMemberModel`s. */
export interface LiveMemberGroupModel {
  id: string;
  wid: string;
  name: string;
  description: string | null;
}

/** A member of a member group. */
export interface LiveMemberGroupMemberModel {
  id: string;
  wid: string;
  groupId: string;
  uid: string;
}

export interface LiveUserModel {
  id: string;
  email: string;
  displayName: string;
}

/**
 * The synced entities with their models and scopes with their params, optionally with the columns filters may
 * use to type them. Modules add theirs by augmenting this interface:
 * `declare module '@lyvely/core/shared' { interface LiveEntities { ... } }`.
 */
export interface LiveEntities {
  content: {
    model: ContentModel;
    filterable: 'id' | 'wid' | 'type' | 'parentId' | 'title' | 'text' | 'visibility' | 'createdBy';
    scopes: { workspace: { wid: string } };
  };
  workspaces: {
    model: LiveWorkspaceModel;
    filterable: 'id' | 'name' | 'handle' | 'type' | 'visibility' | 'ownerId';
    scopes: { mine: {}; workspace: { wid: string } };
  };
  member_groups: {
    model: LiveMemberGroupModel;
    filterable: 'id' | 'wid' | 'name';
    scopes: { workspace: { wid: string } };
  };
  member_group_members: {
    model: LiveMemberGroupMemberModel;
    filterable: 'id' | 'wid' | 'groupId' | 'uid';
    scopes: { workspace: { wid: string } };
  };
  users: {
    model: LiveUserModel;
    filterable: 'id' | 'email' | 'displayName';
    scopes: { me: {} };
  };
}

export type LiveEntityName = keyof LiveEntities;
export type LiveModel<E extends LiveEntityName = LiveEntityName> = LiveEntities[E]['model'];
type LiveFilterable<E extends LiveEntityName> = LiveEntities[E] extends {
  filterable: infer F extends string;
}
  ? F
  : string;

type ScopeInput<
  E extends LiveEntityName,
  S extends keyof LiveEntities[E]['scopes'],
> = {} extends LiveEntities[E]['scopes'][S]
  ? { params?: LiveEntities[E]['scopes'][S] }
  : { params: LiveEntities[E]['scopes'][S] };

/** What a client watches: the rows of an entity in a scope that match a filter. */
export type LiveSubscription<E extends LiveEntityName = LiveEntityName> = E extends LiveEntityName
  ? {
      [S in keyof LiveEntities[E]['scopes'] & string]: {
        entity: E;
        scope: S;
        filter?: EntityDNF<LiveFilterable<E>>;
        /**
         * `true` (default): the current matches first, then their changes.
         * `false`: only rows changed or created afterwards, e.g. to detect new stream entries.
         */
        snapshot?: boolean;
      } & ScopeInput<E, S>;
    }[keyof LiveEntities[E]['scopes'] & string]
  : never;

/** Keys of the subscriptions the server adds to every signed-in session. */
export const DEFAULT_LIVE_KEYS = { user: '$user', workspaces: '$workspaces' } as const;

const filterValue = z.union([z.string().max(200), z.number(), z.boolean(), z.null()]);

export const liveSubscribeSchema = z.object({
  sessionId: z.uuid(),
  /** Chosen by the client; keys starting with `$` are reserved. Subscribing to an existing key replaces it. */
  key: z.string().min(1).max(500).regex(/^[^$]/),
  entity: z.string().max(100),
  scope: z.string().max(100),
  params: z.record(z.string(), z.unknown()).default({}),
  filter: z
    .array(z.record(z.string(), z.union([filterValue, z.array(filterValue).max(100)])))
    .max(20)
    .default([{}]),
  snapshot: z.boolean().default(true),
});

export type LiveSubscribeInput = z.input<typeof liveSubscribeSchema>;

/** Messages of the `live.sync` stream, delivered in order. */
export type LiveSyncMessage =
  | { kind: 'sync.ready'; sessionId: string }
  /** Replaces the rows of a subscription. */
  | { kind: 'sync.snapshot'; key: string; entity: string; models: LiveModel[] }
  /** A row was created or changed and matches these subscriptions. */
  | { kind: 'sync.upsert'; keys: string[]; entity: string; model: LiveModel }
  /**
   * A row left these subscriptions: deleted, filtered out or no longer visible. It may not have been in them:
   * the server doesn't track which rows a client holds.
   */
  | { kind: 'sync.remove'; keys: string[]; entity: string; id: string }
  /** These snapshot-less subscriptions may have missed changes; reload what they watch. */
  | { kind: 'sync.resync'; keys: string[] }
  /** The server ended a subscription, e.g. because access was lost. */
  | { kind: 'sync.closed'; key: string; code: string; message?: string };

/** Stable subscription identity regardless of clause, field or IN-list ordering. */
export function liveSubscriptionKey(input: LiveSubscription): string {
  const clauses = (input.filter ?? [{}]).map((clause) =>
    Object.fromEntries(
      Object.entries(clause)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([field, value]) => [
          field,
          Array.isArray(value) ? [...new Set(value)].sort(compareJson) : value,
        ])
    )
  );
  const params = Object.fromEntries(
    Object.entries(input.params ?? {}).sort(([a], [b]) => a.localeCompare(b))
  );
  const filter = [...new Set(clauses.map((clause) => JSON.stringify(clause)))].sort();
  return JSON.stringify([input.entity, input.scope, params, filter, input.snapshot ?? true]);
}

function compareJson(a: unknown, b: unknown) {
  return JSON.stringify(a).localeCompare(JSON.stringify(b));
}
