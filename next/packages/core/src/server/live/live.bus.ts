import { EventPublisher } from '@orpc/server';
import type { ProfileLiveEvent, UserLiveEvent } from '@/shared';

/**
 * In-process pub/sub for live events.
 *
 * Running more than one server instance needs a Redis bridge that forwards `publish*` calls between instances.
 */
export class LiveBus {
  private readonly profiles = new EventPublisher<Record<string, ProfileLiveEvent>>();
  private readonly users = new EventPublisher<Record<string, UserLiveEvent>>();

  publishProfileEvent<TEvent extends ProfileLiveEvent>(event: TEvent) {
    this.profiles.publish(event.pid, event);
  }

  publishUserEvent<TEvent extends UserLiveEvent>(event: TEvent) {
    this.users.publish(event.uid, event);
  }

  /** Registers the subscription immediately; events published afterwards are buffered until read. */
  subscribeProfile(pid: string, signal?: AbortSignal) {
    return this.profiles.subscribe(pid, { signal });
  }

  subscribeUser(uid: string, signal?: AbortSignal) {
    return this.users.subscribe(uid, { signal });
  }

  /** Number of profiles and users with at least one subscriber. */
  get topicCount() {
    return this.profiles.size + this.users.size;
  }
}
