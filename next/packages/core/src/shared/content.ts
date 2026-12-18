import { z } from 'zod';
import type { WorkspaceFeature } from './features';
import type { WorkspacePermission } from './permissions';
import type { ContentRole, WorkspaceRole } from './roles';

export const zId = z.uuid();

/** A calendar day as `YYYY-MM-DD`, e.g. the day a task was done on in the viewer's calendar. */
export const zDate = z.iso.date();

/** Metadata of a content entry, in the shape v1's `ContentMetadataModel` used. */
export interface ContentMeta {
  createdBy: string;
  /** Who the content is shown as written by. v2 only creates content as users so far. */
  createdAs: { type: 'user' | 'workspace' | 'organization'; authorId: string };
  createdAt: Date;
  updatedAt: Date;
  parentId: string | null;
  /** Sort key of the workspace stream, in milliseconds. */
  streamSort: number;
  /** Role level that may see the content. */
  visibility: number;
  archived: boolean;
  /** Number of replies, including replies the viewer can't see. */
  childCount: number;
  /** Position within lists sorted by hand, e.g. a calendar plan interval. */
  sortOrder: number | null;
  /** Users with the content role `manager` on this content. */
  managerIds: string[];
  /** Users with the content role `assignee` on this content. */
  assigneeIds: string[];
  /** Roles of content permissions set for this content, which override the workspace settings. */
  permissions: Record<string, ContentRole>;
  /** Member groups of content permissions set for this content, which replace those of the workspace settings. */
  permissionGroups: Record<string, string[]>;
}

/**
 * A content entry as clients receive it, in the shape of v1's `ContentModel` so existing components keep working.
 * Storage is flat; see `toContentModel`.
 */
export interface ContentModel<TType extends string = string, TConfig = unknown, TState = unknown> {
  id: string;
  oid: string | null;
  wid: string;
  type: TType;
  content: { title: string | null; text: string | null };
  meta: ContentMeta;
  /** Ids of the workspace's tags, see `tags.list`. */
  tagIds: string[];
  config: TConfig;
  state: TState;
}

/** Cursor of a content stream, compatible with v1's `IStreamState`. Sort values are `meta.streamSort`. */
export interface StreamState {
  head?: number;
  headIds?: string[];
  tail?: number;
  tailIds?: string[];
  /** Whether the oldest entry was loaded. */
  isEnd?: boolean;
}

export interface StreamPage<TModel extends ContentModel = ContentModel> {
  /** Newest first. */
  models: TModel[];
  state: StreamState;
  hasMore: boolean;
}

/** The parts of a content row a content type controls. */
export interface ContentParts<TConfig, TState> {
  title?: string | null;
  text?: string | null;
  config: TConfig;
  state: TState;
}

/**
 * Create and update are generic over the schemas, not their output types, so clients see the schemas' input
 * types; `z.ZodType<T>` would type the input as `unknown`.
 */
export interface ContentTypeDefinition<
  TType extends string = string,
  TConfig = any,
  TState = any,
  TCreate extends z.ZodType = z.ZodType,
  TUpdate extends z.ZodType = z.ZodType,
> {
  /** Unique type id stored in `content.type`. */
  type: TType;
  config: z.ZodType<TConfig>;
  state: z.ZodType<TState>;
  /** Input schema of `<module>.create`. */
  create: TCreate;
  /** Input schema of `<module>.update`. */
  update: TUpdate;
  permissions: {
    /** Required to create content of this type. */
    create: WorkspacePermission;
  };
  /** If set, the type's procedures fail while the feature is disabled in the workspace. */
  feature?: WorkspaceFeature;
  /** Default visibility of new content. Defaults to `member`. */
  visibility?: WorkspaceRole;
  /** Maps validated create input to the stored parts of the row. */
  build(input: z.output<TCreate>): ContentParts<TConfig, TState>;
  /** Maps validated update input to the changed parts of the row. */
  applyUpdate(
    current: ContentModel<TType, TConfig, TState>,
    input: z.output<TUpdate>
  ): Partial<ContentParts<TConfig, TState>>;
}

/** Content type of messages from the platform itself, see `createSystemMessage`. */
export const SYSTEM_MESSAGE_TYPE = 'system-message';

/** `title` and `text` of a system message are translation keys filled with these params. */
export interface SystemMessageConfig {
  params: Record<string, string>;
}

export type ModelOf<T extends ContentTypeDefinition> =
  T extends ContentTypeDefinition<infer TType, infer TConfig, infer TState>
    ? ContentModel<TType, TConfig, TState>
    : never;

export function defineContentType<
  TType extends string,
  TConfig,
  TState,
  TCreate extends z.ZodType,
  TUpdate extends z.ZodType,
>(definition: ContentTypeDefinition<TType, TConfig, TState, TCreate, TUpdate>) {
  return definition;
}
