import { createLyvelyClient, type LyvelyClient } from '@lyvely/core/client';
import type { messagesModule } from '@lyvely/messages/server';
import { translateErrors } from './v2.errors';

/**
 * Connects v1 clients to the v2 API while the web app is ported. v1 stores and components keep calling their
 * clients; the clients in this package call v2 procedures and map the results to v1 models.
 *
 * Remove a client's bridge once no store uses it anymore, and the whole package once all stores are ported.
 */
let client: LyvelyClient | undefined;
let rpcUrl: string | undefined;
let currentProfileId: () => string | undefined = () => undefined;

/** Called by `initApiRepository`; `apiUrl` is the v2 RPC endpoint, e.g. `https://lyvely.app/rpc`. */
export function initV2Bridge(url: string) {
  rpcUrl = url;
  client = createLyvelyClient({
    url,
    fetch: (request, init) => fetch(request, { ...init, credentials: 'include' }),
    interceptors: [translateErrors],
  });
}

export function v2(): LyvelyClient {
  if (!client) throw new Error('v2 bridge used before initApiRepository');
  return client;
}

export const v2Messages = () => v2().module<typeof messagesModule>('messages');

export function v2RpcUrl(): string {
  if (!rpcUrl) throw new Error('v2 bridge used before initApiRepository');
  return rpcUrl;
}

/** v1 resolved `profiles/:pid` from the active profile; the web profiles module registers that profile here. */
export function setCurrentProfileIdProvider(provider: () => string | undefined) {
  currentProfileId = provider;
}

export function resolvePid(options?: { pid?: string }): string {
  const pid = options?.pid ?? currentProfileId();
  if (!pid) throw new Error('No active profile for a profile request');
  return pid;
}

/** For v1 clients whose feature is not ported yet. */
export function notPorted(feature: string): never {
  throw new Error(`${feature} is not available in v2 yet`);
}
