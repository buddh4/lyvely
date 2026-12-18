import { and, count, eq } from 'drizzle-orm';
import { fail, ok, type Db, type Result } from '@lyvely/core/server';
import type { PollCounts } from './shared';
import { pollVotes } from './tables';

export async function countVotes(db: Db, cid: string): Promise<PollCounts> {
  const rows = await db
    .select({ optionId: pollVotes.optionId, votes: count() })
    .from(pollVotes)
    .where(eq(pollVotes.cid, cid))
    .groupBy(pollVotes.optionId);
  return Object.fromEntries(rows.map((row) => [row.optionId, row.votes]));
}

/** The option the user voted for, or `null`. */
export async function findVote(db: Db, cid: string, uid: string): Promise<string | null> {
  const [vote] = await db
    .select({ optionId: pollVotes.optionId })
    .from(pollVotes)
    .where(and(eq(pollVotes.cid, cid), eq(pollVotes.uid, uid)))
    .limit(1);
  return vote?.optionId ?? null;
}

export type VoteFailure = 'already_voted';

/** Records a vote. With `allowRevote` an existing vote changes to the new option. */
export async function castVote(
  db: Db,
  vote: { cid: string; uid: string; optionId: string },
  allowRevote: boolean
): Promise<Result<void, VoteFailure>> {
  const insert = db.insert(pollVotes).values(vote);
  const inserted = allowRevote
    ? await insert
        .onConflictDoUpdate({
          target: [pollVotes.cid, pollVotes.uid],
          set: { optionId: vote.optionId },
        })
        .returning()
    : await insert.onConflictDoNothing().returning();
  return inserted.length ? ok(undefined) : fail('already_voted');
}

export async function deleteVotes(db: Db, cid: string): Promise<void> {
  await db.delete(pollVotes).where(eq(pollVotes.cid, cid));
}
