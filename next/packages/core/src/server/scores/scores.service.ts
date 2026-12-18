import { sql } from 'drizzle-orm';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
import { workspaces } from '../workspaces/workspaces.tables';
import { scoreEntries } from './scores.tables';

export interface ScoreEntryInput {
  wid: string;
  oid: string | null;
  uid: string;
  cid?: string;
  points: number;
  /** `YYYY-MM-DD` */
  date: string;
}

/**
 * Adds points to a workspace's score; negative points take them back. Returns the new score. The workspace row
 * changes, so live clients see the new score.
 */
export async function addScore(
  db: Db,
  platform: LyvelyPlatform,
  entry: ScoreEntryInput
): Promise<number> {
  return crudTransaction(db, platform, async (_tx, crud) => {
    await crud.insert(scoreEntries, { ...entry, cid: entry.cid ?? null });
    const updated = await crud.update(workspaces, entry.wid, {
      score: sql`${workspaces.score} + ${entry.points}`,
    });
    if (!updated) throw new Error('Workspace of score entry not found');
    return updated.score;
  });
}
