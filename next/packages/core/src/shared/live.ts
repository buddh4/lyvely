import type { WorkspaceRole } from './roles';

/** An event on a workspace topic. Modules publish their own kinds, prefixed with their module id. */
export interface WorkspaceLiveEvent {
  kind: string;
  wid: string;
  /** Subscribers below this role don't receive the event. */
  visibility: WorkspaceRole;
}

/** An event on a user topic, delivered only to that user. */
export interface UserLiveEvent {
  kind: string;
  uid: string;
}

/** The kinds of content writes, see the content events. */
export type ContentChangeAction = 'created' | 'updated' | 'deleted';

/** Subscription is active. */
export interface LiveReadyEvent {
  kind: 'live.ready';
}
