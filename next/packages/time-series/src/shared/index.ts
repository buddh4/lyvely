import type { UserLiveEvent, WorkspaceLiveEvent } from '@lyvely/core/shared';
import type { DataPoint } from './time-series';

export * from './time-series';

/** Published when a shared value changes; `kind` is `<module id>.dataPoint`. */
export interface SharedDataPointEvent extends WorkspaceLiveEvent {
  dataPoint: DataPoint;
}

/** Sent to the user's sessions when their value of a per-user time series changes. */
export interface UserDataPointEvent extends UserLiveEvent {
  wid: string;
  dataPoint: DataPoint;
}
