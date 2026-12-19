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
pnpm dev:docs      # docs on http://localhost:3001, needs nothing else running
pnpm dev:server:static    # server on :8080 that also serves the built web app, run `pnpm --filter @lyvely/web-app build` first
```

```bash
pnpm test          # integration tests against in-process PGlite, no database needed
TEST_DATABASE_URL=postgres://lyvely:lyvely@localhost:5432/lyvely pnpm test   # against real PostgreSQL (use in CI)
pnpm typecheck
```

With `TEST_DATABASE_URL`, each run creates and drops its own `lyvely_test_*` database, so the user needs
`CREATEDB`. PGlite is an optional peer dependency used only by `@lyvely/core/testing`.

After changing core tables: `pnpm db:generate <name>`, e.g. `pnpm db:generate add-tags`.

## Layout

| Path                                                  | Contents                                                                                                                                                              |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/shared`                            | Roles, permissions, features, content type contract, live event types. Safe for client and server.                                                                    |
| `packages/core/src/server`                            | `createLyvelyServer`, `defineModule`, platform registries, tables, procedures and middleware, auth, workspaces, content, live bus.                                    |
| `packages/core/src/client`                            | `createLyvelyClient` with typed core and per-module clients, `ContentCache` for live events.                                                                          |
| `packages/core/src/testing`                           | `createTestDatabase()`: PGlite or a throwaway PostgreSQL database.                                                                                                    |
| `packages/core/drizzle`                               | Core migrations, shipped with the package.                                                                                                                            |
| `packages/messages`                                   | A module that is just a content type.                                                                                                                                 |
| `apps/server`                                         | The Lyvely distribution: `createLyvelyServer` with the modules of this repository, plus tests.                                                                        |
| `packages/ui`, `packages/dates`, `packages/utils`     | v1's component library, date helpers and plain helpers.                                                                                                               |
| `packages/web`                                        | v1's web app (`LyvelyWebApp`, module system, layouts, stores), running on v2.                                                                                         |
| `packages/legacy-interface`, `packages/legacy-common` | **Temporary bridge.** v1's models, enums and permission helpers; the clients the ported screens use call v2 (`src/bridge`). Shrinks as stores move to the v2 clients. |
| `apps/web`                                            | Starts `LyvelyWebApp` with Tailwind, like v1's PWA app.                                                                                                               |
| `apps/docs`                                           | Docusaurus documentation site, copied from v1 and not yet updated for the v2 API.                                                                                     |
| `examples/polls-project`                              | A project outside this workspace: installs the packed packages and adds its own Polls module.                                                                         |

## The v1 web app on v2

Ported so far: login, the workspace layout and menus, the workspace stream with messages, replies and live updates.
Other v1 clients still call the old REST API and fail with 404; they are bridged or replaced one at a time:

- A ported client keeps its v1 signature and maps v2 results to v1 models (`legacy-interface/src/**/*.client.ts`,
  helpers in `src/bridge`). Stores and components stay unchanged.
- Failed v2 calls reach stores as v1 exceptions (`legacy-interface/src/bridge/v2.errors.ts`), so their `instanceof`
  checks keep working. A reason that belongs to a form field is mapped there too, e.g. `email_taken`.
- Content is plain `ContentModel` objects. `registerContentType` takes a type's shared definition, and forms validate
  against its schemas (`createI18nValidator`). Messages are fully converted; use them as the template for other types.
- The live store subscribes over the v2 WebSocket and emits v1 events (`content` / `contentUpdateStateEvent`).
- Ported packages compile with v1's TypeScript settings (`tsconfig.legacy.json`), to be tightened one by one.
- `tools/rewrite-alias.mjs` rewrites v1 `@/…` imports and package names when copying more v1 code.

## Writing a module

A module is one package (or folder) with `shared` and `server` parts:

```ts
// shared: definitions used by server and web
export const PollsFeature = defineFeature({
  id: 'polls',
  moduleId: 'polls',
  type: 'workspace',
  enabledByDefault: false,
});
export const CreatePollPermission = definePermission({
  id: 'polls.create',
  moduleId: 'polls',
  type: 'workspace',
  default: 'member',
});
export const PollType = defineContentType({
  type: 'poll',
  create,
  update,
  config,
  state,
  permissions: { create: CreatePollPermission },
  feature: PollsFeature,
  build,
  applyUpdate,
});

// server
export const pollsModule = defineModule({
  id: 'polls',
  contentTypes: [PollType],
  permissions: [VotePollPermission],
  config: z.object({ allowRevote: z.boolean().default(true) }),
  migrations: findMigrations(import.meta.url),
  router: {
    ...contentCrud(PollType), // create, update, delete, get, list + live events
    vote: contentProcedure(PollType, 'read', { optionId: z.string() })
      .use(requirePermission(VotePollPermission))
      .handler(async ({ context, input }) => {
        /* … */
      }),
  },
  setup(platform) {
    platform.events.on(tableEvent(content, 'deleted'), async ({ db, row }) => {
      /* … */
    });
  },
});
```

| Contract                                | What it does                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contentCrud(type)`                     | Generic procedures with permission, feature and policy checks; every write emits a server-side content event and reaches syncing clients through `live.sync`. |
| `contentProcedure(type, action, shape)` | Base for domain procedures: loads the content and checks access.                                                                                              |
| `requirePermission`, `requireFeature`   | Access checks a workspace can configure (`workspaces.setPermission`, `workspaces.setFeature`).                                                                |
| `definePolicy` / `overridePolicy`       | Named access rules a project can replace, e.g. `ContentWritePolicy`.                                                                                          |
| `platform.events`                       | Typed server events between modules.                                                                                                                          |
| `platform.live.publishWorkspaceEvent`   | Custom live events, e.g. `polls.voted`.                                                                                                                       |
| `platform.moduleConfig(module)`         | The module's validated entry in `config.modules`.                                                                                                             |
| `migrations`                            | The module's drizzle folder; it runs with its own migrations table after core's.                                                                              |

Routers handle input, access checks and the response shape; queries live in services. A router never imports
tables or `drizzle-orm`; it calls service functions, which take `db` as their first argument
(see `examples/polls-project/src/modules/polls/polls.service.ts`).

A service that can fail for expected reasons returns `Result<T, Reason>` (`ok(value)` / `fail('email_taken')`)
instead of `null`. The router maps every reason with `unwrapOrThrow(result, { email_taken: { code, message } })`;
the client receives the reason as `error.data.reason`, and a new reason fails to compile until each router maps it.

On the client, a module is typed from itself, not from the whole project:

```ts
const client = createLyvelyClient({ url: '/rpc' });
const polls = client.module<typeof pollsModule>('polls'); // type-only import of the module
await polls.vote({ wid, cid, optionId: 'o1' });
```

## Starting a project

```ts
const lyvely = createLyvelyServer({
  modules: [messagesModule, pollsModule],
  config: { modules: { polls: { allowRevote: false } } }, // optional
  policies: [overridePolicy(ContentWritePolicy, myRule)], // optional
});
await lyvely.start();
```

`@lyvely/core/server` merges its defaults, the environment and `config`, in this order. It reads secrets and values that
differ per deployment from `DATABASE_URL`, `PORT`, `LYVELY_JWT_SECRET`, `LYVELY_REGISTRATION_MODE`,
`LYVELY_ALLOWED_ORIGINS`, `LYVELY_CORS_ORIGINS` and `LYVELY_STATIC_ROOT`; everything else is set in `config`. Outside of
`NODE_ENV=production`, the defaults allow registration, trust `localhost:3000` and use a development secret.

Set `staticRoot` to a built web app to serve it from the same server. By default
the web app has to share the server's origin, either this way or through a reverse proxy. For a web app on another
origin, set `config.cors`, build it with `VITE_APP_API_URL`, and on another site also set
`auth.cookieSameSite: 'none'`.

`examples/polls-project` does exactly this against the built packages:

```bash
pnpm pack:local                       # builds packages/* with tsdown into .packs/*.tgz
cd examples/polls-project && pnpm install --force && pnpm test
```

## Upgrading sessions

Core migration `0025_sessions` creates the session table and a PostgreSQL revocation trigger. Replace all servers
together when upgrading from JWT cookies. Existing cookies will require a fresh sign-in, and old servers would
still accept JWTs. Keep `LYVELY_JWT_SECRET` configured for purpose-specific signed links.

## Not done yet

- Remaining v1 screens: registration, account settings, workspace settings, tags, notifications, invitations, avatars
- Moving stores from the bridge to the v2 clients, then removing `legacy-interface` and `legacy-common`
- Distributed transport for custom module/user live events (content updates already use PostgreSQL)
- Optional session renewal (sessions currently have a fixed lifetime)
- Global (non-workspace) permissions and features
- Invitations (`workspaces.setMember` stands in), tags, archiving, streams, files, notifications, mails, i18n
- Package names are `@lyvely/*` until the v2 packages replace the v1 ones on npm

## Live sync

Clients keep entities up to date over one WebSocket stream, `live.sync`. A subscription names an entity, a
scope and an optional DNF filter. The server checks every database change against the subscriptions in
memory and pushes only the changed row to the sessions it matches.

```ts
const { entities, ready, error, resyncs } = useLiveEntities(() => ({
  entity: 'content',
  scope: 'workspace',
  params: { wid: workspaceId.value },
  filter: [{ id: visibleIds.value }],
}));

// New root entries of a stream: no snapshot, only rows created or changed from now on.
const { entities: incoming } = useLiveEntities(() => ({
  entity: 'content',
  scope: 'workspace',
  params: { wid: workspaceId.value },
  filter: [{ parentId: null }],
  snapshot: false,
}));

// Synced for every signed-in user.
const user = useLiveUser();
const workspaces = useLiveWorkspaces();
```

### Protocol

1. `live.sync` opens a session and sends `sync.ready` with its `sessionId`. Signed-in sessions are
   subscribed to their user (`$user`) and workspaces (`$workspaces`).
2. `live.subscribe({ sessionId, key, entity, scope, params, filter, snapshot })` adds or replaces a
   subscription. It fails with `BAD_REQUEST` for unknown entities, scopes, params or filter fields, and with
   `NOT_FOUND` if the scope is not visible. Unless `snapshot` is `false`, a `sync.snapshot` follows.
3. The stream then delivers, in order:
   - `sync.upsert { keys, model }`: a row was created or changed and matches these subscriptions
   - `sync.remove { keys, id }`: a row stopped matching: deleted, filtered out or no longer visible. The server
     doesn't track which rows a client holds, so it may name subscriptions that don't hold the row
   - `sync.resync { keys }`: changes may have been missed; snapshot-less subscriptions should reload
   - `sync.closed { key, code }`: access was lost, e.g. a membership was removed

Filters are DNF over the entity's uuid, text, integer and boolean columns (except its `privateColumns`): the
outer array is OR, fields within a clause are AND, and array values mean IN.
`[{ id: [a, b], type: 'message' }, { id: c }]` matches messages a and b, and c. An omitted filter (or `[{}]`)
matches the whole scope; `[]` and `{ id: [] }` match nothing. Snapshots are limited to 1000 rows.

### How changes are matched

Triggers send every change of a live table on the `lyvely_entities` channel, with the old and new access values
(`id` and the entity's `accessColumns`) and, for updates, the names of the changed columns. Updates that change
nothing don't notify. For each change, the server:

1. revalidates subscriptions whose access may have changed (membership or workspace visibility changes):
   they get a new snapshot, or `sync.closed` if access was lost
2. loads the row once, as it is now
3. looks up the subscriptions of the entity's old and new partition (e.g. the workspace) and evaluates their scope
   on the access values and their filter on the row:
   - `upsert` if the viewer may see the row and the filter matches
   - `remove` if the viewer may still see it but a column of the filter changed, so it may have matched before
   - `remove` if the viewer could see it before but no longer may (deleted, moved, visibility changed), whatever
     the filter: the old row is not available to evaluate it
   - nothing otherwise, so viewers who couldn't see a row learn nothing about it

The server keeps no state per row, so its memory grows with subscriptions only.

Changes, snapshots and subscription updates run one at a time, so a session receives row states in the order
they were read. Every server listens itself and serves its own sessions. Notifications are not durable: after a
listener reconnect, snapshots are reloaded and the other subscriptions receive `sync.resync`. After a socket
reconnect, the client resubscribes and does the same.

The client keeps one reactive object per entity, shared by all subscriptions that contain it, and shares equal
subscriptions between consumers. Signing in or out clears all synced data and opens a new session.

### Making a table live

A module declares its live entities in `LiveEntities` from `@lyvely/core/shared` and lists their definitions in
`defineModule({ liveEntities: [...] })`. The declaration types the model and the scopes with their params, the table
types the rows:

```ts
export const notesLive = defineLiveEntity({
  name: 'notes',
  table: notes,
  // What `matches` reads besides `id`; the trigger sends their old and new values.
  accessColumns: ['wid', 'visibility'],
  partitionField: 'wid',
  deletedAt: notes.deletedAt,
  toModel: (row) => toNoteModel(row),
  scopes: {
    workspace: defineLiveScope({
      ...workspaceAccessScope, // params { wid }, authorization, partition and revalidation
      where: ({ wid }, role) => and(eq(notes.wid, wid), gte(notes.visibility, roleLevel(role)))!,
      matches: (values, { wid }, role) =>
        values.wid === wid && (values.visibility as number) >= roleLevel(role),
    }),
  },
});
```

`where` and `matches` express the same condition, in SQL for snapshots and in memory for changes, where `matches`
only sees the access values. Its migration adds a trigger whose payload contains `id` and every access column,
keyed by row property; a missing key fails the change and resyncs subscribers:

```sql
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE ON notes
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities', '{"id":"id","wid":"wid","visibility":"visibility"}', 'deleted_at'
);
```

The third argument names a soft-delete column; notifications then carry `deleted`. Unknown columns fail the write.
Keep payloads to identifiers and access metadata: PostgreSQL limits them to 8000 bytes. The optional `filterable`
union of a `LiveEntities` entry types client filters.

The v1 content stream subscribes without a snapshot to the root content (or replies) of its workspace. It loads its
pages as before and applies upserts and removes in place; it reloads only on `resync`.

Custom module and user events published through `LiveBus` (`live.workspace`, `live.user`) remain local to the
publishing server.
