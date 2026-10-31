import { EventPublisher } from '@orpc/server';
import type { LiveReadyEvent, ProfileLiveEvent, UserLiveEvent } from '@/shared';

/**
 * Local fan-out to connected clients. Content changes originate from database notifications.
 * Custom module/user events published here remain local to this server.
 */
export class LiveBus {
  private readonly profiles = new EventPublisher<Record<string, ProfileLiveEvent | LiveReadyEvent>>();
  private readonly profileSubscribers = new Map<string, number>();
  private readonly users = new EventPublisher<Record<string, UserLiveEvent>>();

  publishProfileEvent<TEvent extends ProfileLiveEvent>(event: TEvent) {
    this.profiles.publish(event.pid, event);
  }

  publishUserEvent<TEvent extends UserLiveEvent>(event: TEvent) {
    this.users.publish(event.uid, event);
  }

  /** Registers the subscription immediately; events published afterwards are buffered until read. */
  subscribeProfile(pid: string, signal?: AbortSignal) {
    const events = this.profiles.subscribe(pid, { signal });
    if (signal?.aborted) return events;
    this.profileSubscribers.set(pid, (this.profileSubscribers.get(pid) ?? 0) + 1);
    const subscribers = this.profileSubscribers;
    let cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      signal?.removeEventListener('abort', cleanup);
      const remaining = (subscribers.get(pid) ?? 1) - 1;
      if (remaining) subscribers.set(pid, remaining);
      else subscribers.delete(pid);
    }
    signal?.addEventListener('abort', cleanup, { once: true });
    return (async function* () {
      try {
        yield* events;
      } finally {
        cleanup();
      }
    })();
  }

  /** Notification gaps cannot be replayed; clients must replace their snapshot. */
  resyncProfiles() {
    for (const pid of this.profileSubscribers.keys()) this.profiles.publish(pid, { kind: 'live.ready' });
  }

  subscribeUser(uid: string, signal?: AbortSignal) {
    return this.users.subscribe(uid, { signal });
  }

  /** Number of profiles and users with at least one subscriber. */
  get topicCount() {
    return this.profiles.size + this.users.size;
  }
}
