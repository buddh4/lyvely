import { and, arrayOverlaps, between, eq, inArray, sum } from 'drizzle-orm';
import { content, memberships, scoreEntries, users, type Db } from '@lyvely/core/server';
import type { ChartBucket, ChartRange } from '../shared';
import { chartBucket, toChartValues } from './chart-series';

interface ScoreQuery {
  wid: string;
  range: ChartRange;
  from: string;
  to: string;
  /** Only points of content with one of these tags. */
  tagIds?: string[];
}

function scoreConditions(query: ScoreQuery) {
  return and(
    eq(scoreEntries.wid, query.wid),
    between(scoreEntries.date, query.from, query.to),
    query.tagIds?.length ? arrayOverlaps(content.tagIds, query.tagIds) : undefined
  );
}

/** Points earned in a workspace per bucket. */
export async function sumWorkspaceScore(
  db: Db,
  query: ScoreQuery
): Promise<Record<ChartBucket, number>> {
  const bucket = chartBucket(scoreEntries.date, query.range);
  const base = db.select({ bucket, value: sum(scoreEntries.points) }).from(scoreEntries);
  const joined = query.tagIds?.length
    ? base.innerJoin(content, eq(content.id, scoreEntries.cid))
    : base;
  return toChartValues(await joined.where(scoreConditions(query)).groupBy(bucket));
}

/** Points earned per member and bucket; `uids` narrows the members. */
export async function sumUserScores(
  db: Db,
  query: ScoreQuery & { uids?: string[] }
): Promise<{ uid: string; name: string; values: Record<ChartBucket, number> }[]> {
  const members = await db
    .select({ uid: users.id, name: users.displayName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.uid))
    .where(
      and(
        eq(memberships.wid, query.wid),
        query.uids?.length ? inArray(memberships.uid, query.uids) : undefined
      )
    )
    .orderBy(users.displayName);
  if (!members.length) return [];

  const bucket = chartBucket(scoreEntries.date, query.range);
  const base = db
    .select({ uid: scoreEntries.uid, bucket, value: sum(scoreEntries.points) })
    .from(scoreEntries);
  const joined = query.tagIds?.length
    ? base.innerJoin(content, eq(content.id, scoreEntries.cid))
    : base;
  const rows = await joined
    .where(
      and(
        scoreConditions(query),
        inArray(
          scoreEntries.uid,
          members.map((member) => member.uid)
        )
      )
    )
    .groupBy(scoreEntries.uid, bucket);

  return members.map(({ uid, name }) => ({
    uid,
    name,
    values: toChartValues(rows.filter((row) => row.uid === uid)),
  }));
}
