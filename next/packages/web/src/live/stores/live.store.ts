import { onScopeDispose, watch } from 'vue';
import { defineStore } from 'pinia';
import { useEventBus } from '../../core';
import {
  ContentUpdateStateLiveEvent,
  type ILiveEvent,
  v2RpcUrl,
} from '@lyvely-next/legacy-interface';
import { createLyvelyWsClient, type LyvelyClient } from '@lyvely-next/core/client';
import { isContentChangedEvent } from '@lyvely-next/core/shared';
import { useProfileStore } from '../../profiles';
import { useAuthStore } from '../../auth';

const RETRY_MS = 2_000;

type V2LiveEvent = { kind: string; [key: string]: unknown };

/**
 * Live events over the v2 WebSocket, emitted on the event bus as v1 events (`live.<module>.<name>`), so v1 stores
 * and components keep listening with `on()`. Global and content topics are not ported yet.
 */
export const useLiveStore = defineStore('live', () => {
  const profileStore = useProfileStore();
  const authStore = useAuthStore();
  const profileSubscriptions = new Map<string, AbortController>();
  let userSubscription: AbortController | undefined;
  let connection: Promise<{ socket: WebSocket; client: LyvelyClient }> | undefined;
  let initialized = false;

  profileStore.onSwitchProfile((newProfile, oldProfile) => {
    if (oldProfile && oldProfile.id !== newProfile.id) {
      removeProfileSubscription(oldProfile.id);
    }
    addProfileSubscription(newProfile.id);
  });

  // The socket authenticates once, on connect.
  watch(() => [authStore.user?.id, authStore.visitorId], () => { void reconnect(); }, { flush: 'sync' });

  onScopeDispose(() => {
    for (const controller of profileSubscriptions.values()) {
      controller.abort();
    }
    userSubscription?.abort();
    void reconnect();
  });

  function init() {
    if (initialized) return;
    initialized = true;
    if (profileStore.profile) {
      addProfileSubscription(profileStore.profile.id);
    }
    if (authStore.isAuthenticated) {
      addUserSubscription();
    }
  }

  function liveClient(): Promise<LyvelyClient> {
    if (!connection) {
      const current = new Promise<{ socket: WebSocket; client: LyvelyClient }>((resolve, reject) => {
        const url = new URL(v2RpcUrl());
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        url.pathname = url.pathname.replace(/\/rpc\/?$/, '/ws');
        const socket = new WebSocket(url);
        socket.addEventListener('open', () => resolve({ socket, client: createLyvelyWsClient(socket) }), { once: true });
        socket.addEventListener('close', () => {
          if (connection === current) {
            connection = undefined;
          }
          reject(new Error('WebSocket closed'));
        });
      });
      connection = current;
    }
    return connection.then(({ client }) => client);
  }

  async function reconnect() {
    const current = connection;
    connection = undefined;
    (await current?.catch(() => undefined))?.socket.close();
  }

  /** Keeps a subscription open, resubscribing after the socket closed. */
  async function follow(
    open: (client: LyvelyClient, signal: AbortSignal) => Promise<AsyncIterable<V2LiveEvent>>,
    signal: AbortSignal,
    onReady?: () => void
  ) {
    while (!signal.aborted) {
      try {
        for await (const event of await open(await liveClient(), signal)) {
          if (event.kind === 'live.ready') {
            onReady?.();
          } else {
            emitLocalLiveEvent(toV1Event(event));
          }
        }
      } catch (error) {
        if (signal.aborted) return;
        console.debug('Live subscription lost, retrying', error);
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }

  async function openEntitySubscription(input: Parameters<LyvelyClient['core']['live']['entities']>[0], signal: AbortSignal) {
    return (await liveClient()).core.live.entities(input, { signal });
  }

  function addProfileSubscription(pid: string, _topic?: string) {
    if (profileSubscriptions.has(pid)) return;
    const controller = new AbortController();
    profileSubscriptions.set(pid, controller);
    void follow(
      (client, signal) => client.core.live.workspace({ wid: pid }, { signal }) as Promise<AsyncIterable<V2LiveEvent>>,
      controller.signal,
      // Replace snapshots after reconnecting: missed changes can include edits and deletions.
      () => emitLocalLiveEvent({ module: 'content', name: 'resync', pid } as ILiveEvent)
    );
  }

  function removeProfileSubscription(pid: string, _topic?: string) {
    profileSubscriptions.get(pid)?.abort();
    profileSubscriptions.delete(pid);
  }

  function addUserSubscription(_topic?: string) {
    if (userSubscription) return;
    userSubscription = new AbortController();
    void follow(
      (client, signal) => client.core.live.user(undefined, { signal }) as Promise<AsyncIterable<V2LiveEvent>>,
      userSubscription.signal
    );
  }

  function removeUserSubscription(_topic?: string) {
    userSubscription?.abort();
    userSubscription = undefined;
  }

  function addGlobalSubscription(topic: string) {
    console.debug(`Global live topic ${topic} is not available in v2 yet`);
  }

  function removeGlobalSubscription(_topic: string) {}

  function addContentSubscription(_pid: string, cid: string, _topic?: string) {
    console.debug(`Content live topic of ${cid} is not available in v2 yet`);
  }

  function removeContentSubscription(_pid: string, _cid: string, _topic?: string) {}

  /** Maps v2 events to v1's `module` and `name`, e.g. `polls.voted` to module `polls`, name `voted`. */
  function toV1Event(event: V2LiveEvent): ILiveEvent {
    if (isContentChangedEvent(event)) {
      return {
        module: 'content',
        name: ContentUpdateStateLiveEvent.eventName,
        pid: event.wid,
        cid: event.cid,
        parentId: event.model?.meta.parentId ?? undefined,
        streamSort: event.model?.meta.streamSort,
        updatesAvailable: true,
      } as ILiveEvent;
    }
    const [module = '', ...name] = event.kind.split('.');
    return { ...event, module, name: name.join('.') } as ILiveEvent;
  }

  function emitLocalLiveEvent(event: ILiveEvent) {
    useEventBus<any>().emit(createLiveEventType(event.module, event.name), event);
  }

  function createLiveEventType(module: string, name: string) {
    return `live.${module}.${name}`;
  }

  function on<TEvent extends ILiveEvent = ILiveEvent>(
    module: string,
    topic: string,
    handler: (event: TEvent) => void
  ) {
    return useEventBus<any>().on(createLiveEventType(module, topic), handler);
  }

  function off<TEvent extends ILiveEvent = ILiveEvent>(
    module: string,
    topic: string,
    handler: (event: TEvent) => void
  ) {
    return useEventBus<any>().off(createLiveEventType(module, topic), handler);
  }

  return {
    init,
    openEntitySubscription,
    on,
    off,
    addGlobalSubscription,
    removeGlobalSubscription,
    addUserSubscription,
    removeUserSubscription,
    addProfileSubscription,
    removeProfileSubscription,
    addContentSubscription,
    removeContentSubscription,
  };
});
