import type { ContentModel } from './content';
import type { ProfileRole } from './roles';

/** An event on a profile topic. Modules publish their own kinds, prefixed with their module id. */
export interface ProfileLiveEvent {
  kind: string;
  pid: string;
  /** Subscribers below this role don't receive the event. */
  visibility: ProfileRole;
}

/** An event on a user topic, delivered only to that user. */
export interface UserLiveEvent {
  kind: string;
  uid: string;
}

export type ContentChangeAction = 'created' | 'updated' | 'deleted';

/**
 * Published to the profile topic on every content write.
 *
 * `model` holds the content as every reader sees it. It is `null` for deletions.
 */
export interface ContentChangedEvent extends ProfileLiveEvent {
  kind: 'content.changed';
  action: ContentChangeAction;
  cid: string;
  contentType: string;
  model: ContentModel | null;
}

/** First event of every subscription: from here on no event is missed, so clients may (re)load state. */
export interface LiveReadyEvent {
  kind: 'live.ready';
}

export function isContentChangedEvent(event: { kind: string }): event is ContentChangedEvent {
  return event.kind === 'content.changed';
}
