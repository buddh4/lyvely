# Lyvely v2

The v2 rewrite: PostgreSQL + Drizzle, oRPC procedures over HTTP and WebSocket, generic content CRUD with live
updates, and a module contract that third-party projects use the same way core modules do. No NestJS. The v1 web
app (layouts, components, stores) runs on top of it through a temporary bridge.

## Run

```bash
pnpm install
cp apps/server/.env.example apps/server/.env
pnpm db:up         # PostgreSQL 17 in Docker
pnpm dev:server           # server on :8080
pnpm dev:web       # web app on http://localhost:3000, proxies /rpc and /ws to :8080
```

```bash
pnpm test          # integration tests against in-process PGlite, no database needed
TEST_DATABASE_URL=postgres://lyvely:lyvely@localhost:5432/lyvely pnpm test   # against real PostgreSQL (use in CI)
pnpm typecheck
```

With `TEST_DATABASE_URL`, each run creates and drops its own `lyvely_test_*` database, so the user needs
`CREATEDB`. PGlite is an optional peer dependency used only by `@lyvely-next/core/testing`.

After changing core tables: `pnpm db:generate <name>`, e.g. `pnpm db:generate add-tags`.

## Layout

| Path | Contents |
| --- | --- |
| `packages/core/src/shared` | Roles, permissions, features, content type contract, live event types. Safe for client and server. |
| `packages/core/src/server` | `createLyvelyServer`, `defineModule`, platform registries, tables, procedures and middleware, auth, workspaces, content, live bus. |
| `packages/core/src/client` | `createLyvelyClient` with typed core and per-module clients, `ContentCache` for live events. |
| `packages/core/src/testing` | `createTestDatabase()`: PGlite or a throwaway PostgreSQL database. |
| `packages/core/drizzle` | Core migrations, shipped with the package. |
| `packages/messages` | A module that is just a content type. |
| `apps/server` | The Lyvely distribution: `createLyvelyServer` with the modules of this repository, plus tests. |
| `packages/ui`, `packages/dates`, `packages/common` | v1's component library, date helpers and plain helpers. |
| `packages/web` | v1's web app (`LyvelyWebApp`, module system, layouts, stores), running on v2. |
| `packages/legacy-interface`, `packages/legacy-common` | **Temporary bridge.** v1's models, enums and permission helpers; the clients the ported screens use call v2 (`src/bridge`). Shrinks as stores move to the v2 clients. |
| `apps/web` | Starts `LyvelyWebApp` with Tailwind, like v1's PWA app. |
| `examples/polls-project` | A project outside this workspace: installs the packed packages and adds its own Polls module. |

## The v1 web app on v2

Ported so far: login, the workspace layout and menus, the workspace stream with messages, replies and live updates.
Other v1 clients still call the old REST API and fail with 404; they are bridged or replaced one at a time:

- A ported client keeps its v1 signature and maps v2 results to v1 models (`legacy-interface/src/**/*.client.ts`,
  helpers in `src/bridge`). Stores and components stay unchanged.
- The live store subscribes over the v2 WebSocket and emits v1 events (`content` / `contentUpdateStateEvent`).
- Ported packages compile with v1's TypeScript settings (`tsconfig.legacy.json`), to be tightened one by one.
- `tools/rewrite-alias.mjs` rewrites v1 `@/…` imports and package names when copying more v1 code.

## Writing a module

A module is one package (or folder) with `shared` and `server` parts:

```ts
// shared: definitions used by server and web
export const PollsFeature = defineFeature({ id: 'polls', moduleId: 'polls', enabledByDefault: false });
export const CreatePollPermission = definePermission({ id: 'polls.create', moduleId: 'polls', default: 'member' });
export const PollType = defineContentType({ type: 'poll', create, update, config, state,
  permissions: { create: CreatePollPermission }, feature: PollsFeature, build, applyUpdate });

// server
export const pollsModule = defineModule({
  id: 'polls',
  contentTypes: [PollType],
  permissions: [VotePollPermission],
  config: z.object({ allowRevote: z.boolean().default(true) }),
  migrations: findMigrations(import.meta.url),
  router: {
    ...contentCrud(PollType),                       // create, update, delete, get, list + live events
    vote: contentProcedure(PollType, 'read', { optionId: z.string() })
      .use(requirePermission(VotePollPermission))
      .handler(async ({ context, input }) => { /* … */ }),
  },
  setup(platform) {
    platform.events.on(ContentDeletedEvent, async ({ db, model }) => { /* … */ });
  },
});
```

| Contract | What it does |
| --- | --- |
| `contentCrud(type)` | Generic procedures with permission, feature and policy checks; every write publishes `content.changed` and a server-side content event. |
| `contentProcedure(type, action, shape)` | Base for domain procedures: loads the content and checks access. |
| `requirePermission`, `requireFeature` | Access checks a workspace can configure (`workspaces.setPermission`, `workspaces.setFeature`). |
| `definePolicy` / `overridePolicy` | Named access rules a project can replace, e.g. `ContentWritePolicy`. |
| `platform.events` | Typed server events between modules. |
| `platform.live.publishWorkspaceEvent` | Custom live events, e.g. `polls.voted`. |
| `platform.moduleConfig(module)` | The module's validated entry in `config.modules`. |
| `migrations` | The module's drizzle folder; it runs with its own migrations table after core's. |

Routers handle input, access checks and the response shape; queries live in services. A router never imports
tables or `drizzle-orm`; it calls service functions, which take `db` as their first argument
(see `examples/polls-project/src/modules/polls/polls.service.ts`).

A service that can fail for expected reasons returns `Result<T, Reason>` (`ok(value)` / `fail('email_taken')`)
instead of `null`. The router maps every reason with `unwrapOrThrow(result, { email_taken: { code, message } })`;
the client receives the reason as `error.data.reason`, and a new reason fails to compile until each router maps it.

On the client, a module is typed from itself, not from the whole project:

```ts
const client = createLyvelyClient({ url: '/rpc' });
const polls = client.module<typeof pollsModule>('polls');   // type-only import of the module
await polls.vote({ wid, cid, optionId: 'o1' });
```

## Starting a project

```ts
const lyvely = createLyvelyServer({
  modules: [messagesModule, pollsModule],
  config: { auth: { jwtSecret }, allowedOrigins, modules: { polls: { allowRevote: false } } },
  database: process.env.DATABASE_URL,
  policies: [overridePolicy(ContentWritePolicy, myRule)],   // optional
});
await lyvely.start({ port: 8080 });
```

`examples/polls-project` does exactly this against the built packages:

```bash
pnpm pack:local                       # builds packages/* with tsdown into .packs/*.tgz
cd examples/polls-project && pnpm install --force && pnpm test
```

## Not done yet

- Remaining v1 screens: registration, account settings, workspace settings, tags, notifications, invitations, avatars
- Moving stores from the bridge to the v2 clients, then removing `legacy-interface` and `legacy-common`
- Distributed transport for custom module/user live events (content updates already use PostgreSQL)
- Session refresh and revocation (sessions are 30-day JWT cookies)
- Global (non-workspace) permissions and features
- Invitations (`workspaces.setMember` stands in), tags, archiving, streams, files, notifications, mails, i18n
- Package names are `@lyvely-next/*` until the v2 packages replace the v1 ones on npm

## Database-driven live content

Content inserts, updates and deletes (including direct SQL) are tracked by a PostgreSQL trigger.
Each server holds a dedicated `LISTEN lyvely_content` connection and forwards committed changes to its
local WebSocket/SSE subscribers. The same trigger and listener API run in PGlite tests.

Notifications contain identifiers and routing metadata; the server loads the current model and checks
subscriber access before delivery. Soft deletes and visibility/workspace changes remove old cached copies.
Domain events remain in the content service and retain their actor information.

Notifications are not a durable event log. On database-listener reconnection, active workspace subscriptions
receive `live.ready` again. Clients must subscribe first, load/replace their snapshot, and buffer changes
while loading. They must also replace snapshots after WebSocket reconnection. The web content stream
reloads on changes and resynchronization. Custom module and user events published through `LiveBus`
remain local to the publishing server.

### Tracking another table

The reusable `notify_entity_change` trigger takes a channel, an allowlist mapping payload keys to column
names, and an optional soft-delete timestamp column. For example, workspaces can use their own ID as the
workspace routing key, without needing content's `wid` or `deleted_at` columns:

```sql
CREATE TRIGGER workspace_change AFTER INSERT OR UPDATE OR DELETE ON workspaces
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_workspaces',
  '{"id":"id","wid":"id","visibility":"visibility"}'
);
```

Each notification contains `schema`, `table`, `operation`, `previous`, and `current`. Selected metadata
is included in each row snapshot along with a reserved `deleted` flag (false when no soft-delete column
is configured). Inserts have `previous: null`; hard deletes have `current: null`. The mapping defaults to
`{"id":"id"}` when omitted. Unknown columns fail the write so configuration errors cannot silently break
routing. Keep the mapping limited to small identifiers and access metadata, within PostgreSQL's notification
payload limit.

Content uses the same function with `deleted_at` as its third argument. Core installs the content, workspace and membership triggers. New tables need an explicit server
query/model mapping and filter allowlist before they can be subscribed to from the web.

### Reactive entity subscriptions in views

```ts
import { ref } from 'vue';
import { useLiveEntities } from '@lyvely-next/web';

const ids = ref([firstContentId, secondContentId]);
const { entities, ready, error, unsubscribe } = useLiveEntities(() => ({
  table: 'content',
  wid: workspaceId.value,
  filter: [{ id: ids.value, type: 'message' }],
}));
```

`entities` is a computed array of readonly reactive entities, `ready` becomes true after the initial
snapshot, and `error` reports subscription failures. Changes update the same entity proxies in place.
The composable follows reactive workspace/filter changes and unsubscribes on component/effect-scope disposal.
`unsubscribe()` releases it early. Non-component consumers can use `useLiveEntitiesStore().subscribe()`
and must release the returned handle themselves.

Filters are DNF: the outer array is OR, fields within each object are AND, and array field values mean
IN. For example, `[{ id: [a, b], type: 'message' }, { id: c }]` matches messages a/b or entity c.
An omitted filter (or `[{}]`) matches all accessible rows in the workspace; `[]` and `{ id: [] }` match
nothing. Filters support equality, IN, and nullable `parentId`. They are validated against a per-table
column allowlist. Tables currently supported are `content` and `workspaces`; every request requires a
workspace scope and is subject to server-side visibility checks. Queries are bounded to 1000 entities.
Narrow larger queries instead of using live subscriptions as an unbounded stream/pagination API.

Equivalent table/workspace/DNF subscriptions share one RPC stream, with a reference count per consumer.
Overlapping filters can use separate streams but share one entity instance per table/ID in the Pinia
app. Entities are evicted after no queries reference them; a stream is aborted only after its last
consumer releases it. All streams use the existing shared WebSocket connection. Signing in/out or
changing users clears cached data and reopens subscriptions using the new session.

The server registers for table/workspace invalidations before loading the first snapshot. Committed
changes rerun the authorized filtered query, and changed snapshots replace query membership: inserts,
filter exits, soft/hard deletes and access changes all converge without accumulating stale entities.
Unrelated writes with unchanged results are suppressed. Socket reconnects load fresh snapshots;
database listener reconnects force snapshots for active queries. Notifications remain non-durable.
