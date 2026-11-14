import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/database';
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
export async function addScore(db: Db, entry: ScoreEntryInput): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.insert(scoreEntries).values({ ...entry, cid: entry.cid ?? null });
    const [updated] = await tx
      .update(workspaces)
      .set({ score: sql`${workspaces.score} + ${entry.points}` })
      .where(eq(workspaces.id, entry.wid))
      .returning({ score: workspaces.score });
    if (!updated) throw new Error('Workspace of score entry not found');
    return updated.score;
  });
}
