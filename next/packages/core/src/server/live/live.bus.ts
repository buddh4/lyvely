import { EventPublisher } from '@orpc/server';
import type { WorkspaceLiveEvent, UserLiveEvent } from '@/shared';

/**
 * Local fan-out of custom module and user events to connected clients, e.g. "someone voted". They stay on the
 * publishing server. Entity changes are synced by `LiveSync`.
 */
export class LiveBus {
  private readonly workspaces = new EventPublisher<Record<string, WorkspaceLiveEvent>>();
  private readonly users = new EventPublisher<Record<string, UserLiveEvent>>();

  publishWorkspaceEvent<TEvent extends WorkspaceLiveEvent>(event: TEvent) {
    this.workspaces.publish(event.wid, event);
  }

  publishUserEvent<TEvent extends UserLiveEvent>(event: TEvent) {
    this.users.publish(event.uid, event);
  }

  /** Registers the subscription immediately; events published afterwards are buffered until read. */
  subscribeWorkspace(wid: string, signal?: AbortSignal) {
    return this.workspaces.subscribe(wid, { signal });
  }

  subscribeUser(uid: string, signal?: AbortSignal) {
    return this.users.subscribe(uid, { signal });
  }

  /** Number of workspaces and users with at least one subscriber. */
  get topicCount() {
    return this.workspaces.size + this.users.size;
  }
}
