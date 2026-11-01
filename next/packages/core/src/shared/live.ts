import type { ContentModel } from './content';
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

export type ContentChangeAction = 'created' | 'updated' | 'deleted';

/**
 * Published to the workspace topic on every content write.
 *
 * `model` holds the content as every reader sees it. It is `null` for deletions.
 */
export interface ContentChangedEvent extends WorkspaceLiveEvent {
  kind: 'content.changed';
  action: ContentChangeAction;
  cid: string;
  contentType: string;
  model: ContentModel | null;
}

/** Subscription is active. Also sent after notification gaps: clients must replace their snapshot. */
export interface LiveReadyEvent {
  kind: 'live.ready';
}

export function isContentChangedEvent(event: { kind: string }): event is ContentChangedEvent {
  return event.kind === 'content.changed';
}
