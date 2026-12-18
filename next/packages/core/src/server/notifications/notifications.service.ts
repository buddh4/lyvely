import { and, desc, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import type { Db } from '../db/database';
import type { LiveBus } from '../live/live.bus';
import { users } from '../users/users.tables';
import {
  notifications,
  type NotificationRoute,
  type NotificationRow,
} from './notifications.tables';

export interface NotifyInput {
  uids: string[];
  /** Clients translate `notifications.types.<type>` with `params`. */
  type: string;
  params?: Record<string, string>;
  route?: NotificationRoute;
  wid?: string;
  actorId?: string;
}

/** Stores a notification for each user and tells their connected clients. */
export async function notify(db: Db, live: LiveBus, input: NotifyInput): Promise<void> {
  const uids = [...new Set(input.uids)].filter((uid) => uid !== input.actorId);
  if (!uids.length) return;
  await db.insert(notifications).values(
    uids.map((uid) => ({
      uid,
      wid: input.wid ?? null,
      type: input.type,
      params: input.params ?? {},
      route: input.route ?? null,
      actorId: input.actorId ?? null,
    }))
  );
  for (const uid of uids) {
    live.publishUserEvent({
      kind: 'notifications.notificationUpdateStateEvent',
      uid,
      updatesAvailable: true,
    });
  }
}

function toNotificationModel(row: NotificationRow, actors: Map<string, string>) {
  return {
    id: row.id,
    type: row.type,
    params: row.params,
    route: row.route,
    wid: row.wid,
    actor: row.actorId ? { id: row.actorId, displayName: actors.get(row.actorId) ?? '' } : null,
    seen: !!row.seenAt,
    createdAt: row.createdAt,
  };
}

export type NotificationModel = ReturnType<typeof toNotificationModel>;

/**
 * A page of a user's notifications, newest first. Ids are time-sortable, so `before` loads older and `after`
 * newer notifications than the given id.
 */
export async function listNotifications(
  db: Db,
  uid: string,
  query: { before?: string; after?: string; limit: number }
): Promise<NotificationModel[]> {
  const rows = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.uid, uid),
        query.before ? lt(notifications.id, query.before) : undefined,
        query.after ? gt(notifications.id, query.after) : undefined
      )
    )
    .orderBy(desc(notifications.id))
    .limit(query.limit);

  const actorIds = [...new Set(rows.flatMap((row) => (row.actorId ? [row.actorId] : [])))];
  const actors = actorIds.length
    ? await db
        .select({ id: users.id, displayName: users.displayName })
        .from(users)
        .where(inArray(users.id, actorIds))
    : [];
  const names = new Map(actors.map((actor) => [actor.id, actor.displayName]));
  return rows.map((row) => toNotificationModel(row, names));
}

export async function markNotificationSeen(
  db: Db,
  live: LiveBus,
  uid: string,
  id: string
): Promise<void> {
  const [row] = await db
    .update(notifications)
    .set({ seenAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.uid, uid), isNull(notifications.seenAt)))
    .returning();
  if (row) {
    live.publishUserEvent({
      kind: 'notifications.notificationSeenStateEvent',
      uid,
      nid: id,
      state: true,
    });
  }
}
