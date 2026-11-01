import { z } from 'zod';
import { zId, type ContentModel } from './content';
import type { WorkspaceRole } from './roles';

/** OR between clauses, AND between fields. Arrays mean IN; [] matches nothing; [{}] matches everything. */
export type EntityDNF<TField extends string = string> = ReadonlyArray<Partial<Record<TField,
  string | number | null | ReadonlyArray<string | number | null>>>>;

export interface LiveWorkspaceModel {
  id: string;
  name: string;
  handle: string;
  type: 'user' | 'group';
  visibility: WorkspaceRole;
  role: WorkspaceRole;
  features: string[];
  permissions: string[];
}

export interface LiveEntityModels {
  content: ContentModel;
  workspaces: LiveWorkspaceModel;
}
export type LiveEntityTable = keyof LiveEntityModels;
export interface LiveEntityFields {
  content: 'id' | 'wid' | 'type' | 'visibility' | 'parentId' | 'createdBy';
  workspaces: 'id' | 'type' | 'visibility' | 'handle' | 'ownerId';
}
export type EntitySubscription<T extends LiveEntityTable = LiveEntityTable> = {
  table: T;
  wid: string;
  filter?: EntityDNF<LiveEntityFields[T]>;
};
export interface EntitySnapshot<T extends LiveEntityTable = LiveEntityTable> {
  kind: 'entities.snapshot';
  table: T;
  wid: string;
  /** Orders snapshots from overlapping queries on the same server. */
  source: string;
  revision: number;
  entities: LiveEntityModels[T][];
}

const text = z.string().max(200);
const idValue = z.union([zId, z.array(zId).max(100)]);
const textValue = z.union([text, z.array(text).max(100)]);
const level = z.number().int().min(0).max(8);
const levelValue = z.union([level, z.array(level).max(9)]);
const contentClause = z.object({
  id: idValue, wid: idValue, type: textValue, visibility: levelValue,
  parentId: z.union([zId, z.null(), z.array(zId.nullable()).max(100)]), createdBy: idValue,
}).partial().strict();
const workspaceClause = z.object({
  id: idValue, type: textValue, visibility: levelValue, handle: textValue, ownerId: idValue,
}).partial().strict();

export const entitySubscriptionSchema = z.discriminatedUnion('table', [
  z.object({ table: z.literal('content'), wid: zId, filter: z.array(contentClause).max(20).default([{}]) }),
  z.object({ table: z.literal('workspaces'), wid: zId, filter: z.array(workspaceClause).max(20).default([{}]) }),
]);

/** Stable subscription identity regardless of clause, field or IN-list ordering. */
export function entitySubscriptionKey(input: EntitySubscription): string {
  const clauses = (input.filter ?? [{}]).map((clause) => Object.fromEntries(
    Object.entries(clause).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key,
      Array.isArray(value) ? [...new Set(value)].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : value,
    ])
  ));
  return JSON.stringify([input.table, input.wid, [...new Set(clauses.map((clause) => JSON.stringify(clause)))].sort()]);
}
