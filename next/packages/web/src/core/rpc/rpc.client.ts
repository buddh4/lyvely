import { createLyvelyClient, type LyvelyClient } from '@lyvely/core/client';

let client: LyvelyClient | undefined;
let rpcUrl: string | undefined;

/** Connects the web app to the API, e.g. at `https://lyvely.app/rpc`. Sessions are cookies, sent along with each call. */
export function initRpcClient(url: string) {
  rpcUrl = url;
  client = createLyvelyClient({
    url,
    fetch: (request, init) => fetch(request, { ...init, credentials: 'include' }),
  });
}

/** The API client; modules get theirs with `v2().module<typeof myModule>(MY_MODULE_ID)`. */
export function v2(): LyvelyClient {
  if (!client) throw new Error('RPC client used before initRpcClient');
  return client;
}

export function v2RpcUrl(): string {
  if (!rpcUrl) throw new Error('RPC client used before initRpcClient');
  return rpcUrl;
}

/** The signed-in user's account, as returned by `account.get`. */
export type Account = Awaited<ReturnType<LyvelyClient['core']['account']['get']>>;

/** Public settings of the platform, as returned by `app.config`. */
export type AppConfig = Awaited<ReturnType<LyvelyClient['core']['app']['config']>>;

/** An uploaded avatar of a user or workspace. */
export type Avatar = Awaited<ReturnType<LyvelyClient['core']['account']['setAvatar']>>;
