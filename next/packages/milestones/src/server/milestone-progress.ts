import type { ContentRow, Db, LyvelyPlatform, SessionUser } from '@lyvely/core/server';
import type { WorkspaceRole } from '@lyvely/core/shared';

/** What a progress provider may read: the viewer, their workspace and the day the plan shows. */
export interface MilestoneProgressContext {
  db: Db;
  platform: LyvelyPlatform;
  user: SessionUser | null;
  wid: string;
  role: WorkspaceRole;
  /** `YYYY-MM-DD` */
  date: string;
}

/**
 * The progress of related content of one type from 0 to 1, by content id, as the viewer sees it. Content left out
 * has no progress, e.g. a note.
 */
export type MilestoneProgressProvider = (
  contents: ContentRow[],
  context: MilestoneProgressContext
) => Promise<Map<string, number>>;

const providers = new WeakMap<LyvelyPlatform, Map<string, MilestoneProgressProvider>>();

/** Lets the module of a content type report its progress, e.g. tasks in their module's `setup`. */
export function registerMilestoneProgress(
  platform: LyvelyPlatform,
  type: string,
  provider: MilestoneProgressProvider
) {
  if (!providers.has(platform)) providers.set(platform, new Map());
  providers.get(platform)!.set(type, provider);
}

/** The progress of related content by content id, from the providers of their types. */
export async function getMilestoneProgress(
  contents: ContentRow[],
  context: MilestoneProgressContext
): Promise<Map<string, number>> {
  const byType = new Map<string, ContentRow[]>();
  for (const row of contents) byType.set(row.type, [...(byType.get(row.type) ?? []), row]);
  const result = new Map<string, number>();
  for (const [type, rows] of byType) {
    const provider = providers.get(context.platform)?.get(type);
    if (!provider) continue;
    for (const [cid, progress] of await provider(rows, context)) result.set(cid, progress);
  }
  return result;
}
