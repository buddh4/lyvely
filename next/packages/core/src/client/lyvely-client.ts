import { createORPCClient, type ClientContext } from '@orpc/client';
import { RPCLink as HttpLink, type RPCLinkOptions } from '@orpc/client/fetch';
import { SimpleCsrfProtectionLinkPlugin } from '@orpc/client/plugins';
import { RPCLink as WsLink } from '@orpc/client/websocket';
import type { AnyRouter, RouterClient } from '@orpc/server';
import type { CoreRouter } from '@/server/app/core.router';

export interface HttpClientOptions {
  /** Base URL of the RPC endpoint, e.g. `https://lyvely.app/rpc`. */
  url: string;
  /** Custom fetch, e.g. to attach cookies outside the browser. */
  fetch?: (request: Request, init?: RequestInit) => Promise<Response>;
  /** Run around every call, e.g. to translate errors. */
  interceptors?: RPCLinkOptions<ClientContext>['interceptors'];
}

type WebSocketLike = ConstructorParameters<typeof WsLink>[0]['websocket'];

/** What a client needs to know about a module: its id and, as a type, its router. */
interface ModuleShape {
  id: string;
  router?: AnyRouter;
}

export interface LyvelyClient {
  /** Auth, workspaces, the content stream and live subscriptions. */
  core: RouterClient<CoreRouter>;
  /**
   * The procedures of one module, typed from the module itself, so module code never depends on which other
   * modules a project installs. Import the module as a type only: `module<typeof pollsModule>('polls')`.
   */
  module<TModule extends ModuleShape>(
    id: TModule['id']
  ): RouterClient<NonNullable<TModule['router']>>;
}

/** Calls procedures over HTTP. The default for queries and mutations. */
export function createLyvelyClient(options: HttpClientOptions): LyvelyClient {
  return wrap(
    createORPCClient(
      new HttpLink({
        url: options.url,
        fetch: options.fetch,
        interceptors: options.interceptors,
        plugins: [new SimpleCsrfProtectionLinkPlugin()],
      })
    )
  );
}

/**
 * Calls procedures over an open WebSocket. Used for live subscriptions; any other procedure works too.
 * All calls share the one connection.
 */
export function createLyvelyWsClient(websocket: WebSocketLike): LyvelyClient {
  return wrap(createORPCClient(new WsLink({ websocket })));
}

function wrap(root: any): LyvelyClient {
  return { core: root, module: (id) => root[id] };
}

/** A client typed from a whole project's router, e.g. for tests of that project. */
export function createHttpClient<TRouter extends AnyRouter>(
  options: HttpClientOptions
): RouterClient<TRouter> {
  return createLyvelyClient(options).core as unknown as RouterClient<TRouter>;
}

export function createWsClient<TRouter extends AnyRouter>(
  websocket: WebSocketLike
): RouterClient<TRouter> {
  return createLyvelyWsClient(websocket).core as unknown as RouterClient<TRouter>;
}
