import { onScopeDispose, watch } from 'vue';
import { defineStore } from 'pinia';
import { useEventBus, v2RpcUrl } from '../../core';
import { type ILiveEvent } from '@lyvely/legacy-interface';
import { createLyvelyWsClient, type LyvelyClient } from '@lyvely/core/client';
import { useWorkspaceStore } from '../../workspaces';
import { useAuthStore } from '../../auth';
import type { LiveSyncTransport } from '../live-sync';

const RETRY_MS = 2_000;

type V2LiveEvent = { kind: string; [key: string]: unknown };

/**
 * Custom module and user events over the v2 WebSocket, emitted on the event bus as v1 events
 * (`live.<module>.<name>`), so v1 stores and components keep listening with `on()`. Entities are synced by
 * `useLiveSyncStore` over the same socket. Global and content topics are not ported yet.
 */
export const useLiveStore = defineStore('live', () => {
  const workspaceStore = useWorkspaceStore();
  const authStore = useAuthStore();
  const workspaceSubscriptions = new Map<string, AbortController>();
  let userSubscription: AbortController | undefined;
  let connection: Promise<{ socket: WebSocket; client: LyvelyClient }> | undefined;
  let initialized = false;

  workspaceStore.onSwitchWorkspace((newWorkspace, oldWorkspace) => {
    if (oldWorkspace && oldWorkspace.id !== newWorkspace.id) {
      removeWorkspaceSubscription(oldWorkspace.id);
    }
    addWorkspaceSubscription(newWorkspace.id);
  });

  // The socket authenticates once, on connect.
  watch(
    () => [authStore.user?.id, authStore.visitorId],
    () => {
      void reconnect();
    },
    { flush: 'sync' }
  );

  onScopeDispose(() => {
    for (const controller of workspaceSubscriptions.values()) {
      controller.abort();
    }
    userSubscription?.abort();
    void reconnect();
  });

  function init() {
    if (initialized) return;
    initialized = true;
    if (workspaceStore.workspace) {
      addWorkspaceSubscription(workspaceStore.workspace.id);
    }
    if (authStore.isAuthenticated) {
      addUserSubscription();
    }
  }

  function liveClient(): Promise<LyvelyClient> {
    if (!connection) {
      const current = new Promise<{ socket: WebSocket; client: LyvelyClient }>(
        (resolve, reject) => {
          const url = new URL(v2RpcUrl());
          url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
          url.pathname = url.pathname.replace(/\/rpc\/?$/, '/ws');
          const socket = new WebSocket(url);
          socket.addEventListener(
            'open',
            () => resolve({ socket, client: createLyvelyWsClient(socket) }),
            { once: true }
          );
          socket.addEventListener('close', () => {
            if (connection === current) {
              connection = undefined;
            }
            reject(new Error('WebSocket closed'));
          });
        }
      );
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
    signal: AbortSignal
  ) {
    while (!signal.aborted) {
      try {
        for await (const event of await open(await liveClient(), signal)) {
          if (event.kind !== 'live.ready') {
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

  /** Entity sync over the shared socket, see `useLiveSyncStore`. */
  const syncTransport: LiveSyncTransport = {
    open: async (signal) => (await liveClient()).core.live.sync(undefined, { signal }),
    subscribe: async (input) => (await liveClient()).core.live.subscribe(input),
    unsubscribe: async (input) => (await liveClient()).core.live.unsubscribe(input),
  };

  function addWorkspaceSubscription(pid: string, _topic?: string) {
    if (workspaceSubscriptions.has(pid)) return;
    const controller = new AbortController();
    workspaceSubscriptions.set(pid, controller);
    void follow(
      (client, signal) =>
        client.core.live.workspace({ wid: pid }, { signal }) as Promise<AsyncIterable<V2LiveEvent>>,
      controller.signal
    );
  }

  function removeWorkspaceSubscription(pid: string, _topic?: string) {
    workspaceSubscriptions.get(pid)?.abort();
    workspaceSubscriptions.delete(pid);
  }

  function addUserSubscription(_topic?: string) {
    if (userSubscription) return;
    userSubscription = new AbortController();
    void follow(
      (client, signal) =>
        client.core.live.user(undefined, { signal }) as Promise<AsyncIterable<V2LiveEvent>>,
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
    const [module = '', ...name] = event.kind.split('.');
    return { ...event, module, name: name.join('.') } as ILiveEvent;
  }

  function emitLocalLiveEvent(event: ILiveEvent) {
    useEventBus<any>().emit(createLiveEventType(event.module, event.name), event);
  }

  function createLiveEventType(module: string, name: string) {
    return `live.${module}.${name}`;
  }

  function on<TEvent = ILiveEvent>(
    module: string,
    topic: string,
    handler: (event: TEvent) => void
  ) {
    return useEventBus<any>().on(createLiveEventType(module, topic), handler);
  }

  function off<TEvent = ILiveEvent>(
    module: string,
    topic: string,
    handler: (event: TEvent) => void
  ) {
    return useEventBus<any>().off(createLiveEventType(module, topic), handler);
  }

  return {
    init,
    syncTransport,
    on,
    off,
    addGlobalSubscription,
    removeGlobalSubscription,
    addUserSubscription,
    removeUserSubscription,
    addWorkspaceSubscription,
    removeWorkspaceSubscription,
    addContentSubscription,
    removeContentSubscription,
  };
});
