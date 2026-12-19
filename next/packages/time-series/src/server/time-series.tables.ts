import { date, index, jsonb, pgTable, smallint, text, unique, uuid } from 'drizzle-orm/pg-core';
import { content, softDeleteColumns, users, workspaceColumns } from '@lyvely/core/server';
import type { CalendarInterval } from '@lyvely/dates';
import type { DataPointValue, DataPointValueType } from '../shared';

/**
 * Values of time series content, one per period and user. Shared time series store theirs without a user. The
 * interval and value type are those the value was entered with, so later config changes don't reinterpret it.
 */
export const dataPoints = pgTable(
  'data_points',
  {
    ...workspaceColumns(),
    ...softDeleteColumns(),
    cid: uuid('cid')
      .notNull()
      .references(() => content.id, { onDelete: 'cascade' }),
    uid: uuid('uid').references(() => users.id, { onDelete: 'cascade' }),
    tid: text('tid').notNull(),
    interval: smallint('interval').$type<CalendarInterval>().notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    valueType: text('value_type').$type<DataPointValueType>().notNull(),
    value: jsonb('value').$type<DataPointValue>().notNull(),
  },
  (t) => [
    // Shared values have no user; there is still only one per period.
    unique('data_points_cid_uid_tid_key').on(t.cid, t.uid, t.tid).nullsNotDistinct(),
    index('data_points_wid_tid_idx').on(t.wid, t.tid),
  ]
);

export type DataPointRow = typeof dataPoints.$inferSelect;
