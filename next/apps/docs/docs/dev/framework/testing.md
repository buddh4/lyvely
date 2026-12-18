# Testing

Lyvely uses [Vitest](https://vitest.dev) for its tests. Most tests are integration tests: they start a real server on
an in-process database and call its procedures through a typed client, just as the web app does.

## Running Lyvely Locally

When working on the Lyvely core platform or implementing a feature, you can start a local environment from the `next`
folder of the monorepository:

```bash
pnpm install
pnpm db:up         # PostgreSQL 17 in Docker
pnpm dev:server    # server on http://localhost:8080
pnpm dev:web       # web app on http://localhost:3000
```

The development server of the web app proxies `/rpc`, `/ws` and `/avatars` to the server, so both share one origin and
the session cookie works without further configuration. Outside of production, the server uses convenient defaults,
such as public registration without email verification, and prints mails to the console.

## Running Tests

Run all tests and the type checks of the monorepository from the `next` folder:

```bash
pnpm test
pnpm typecheck
```

By default, tests run against [PGlite](https://pglite.dev), an in-process PostgreSQL, so they need no database server.
To run them against a real PostgreSQL server, as in continuous integration, set `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgres://lyvely:lyvely@localhost:5432/lyvely pnpm test
```

Each test run then creates and drops its own `lyvely_test_*` database, so the database user needs the `CREATEDB`
privilege.

## Testing a Module

`createTestDatabase` from `@lyvely/core/testing` provides a fresh database for a test run, using PGlite or a throwaway
database on `TEST_DATABASE_URL`. Pass it to `createLyvelyServer` together with your modules, and start the server on a
random port:

```typescript title=test/polls.test.ts
import { createLyvelyClient } from '@lyvely/core/client';
import { createLyvelyServer } from '@lyvely/core/server';
import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { pollsModule } from '../src/modules/polls/server';

let server: Awaited<ReturnType<ReturnType<typeof createLyvelyServer>['start']>>;
let baseUrl: string;

beforeAll(async () => {
  server = await createLyvelyServer({
    modules: [pollsModule],
    env: { NODE_ENV: 'test' },
    database: await createTestDatabase(),
  }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${server.address.port}`;
});

afterAll(async () => {
  await server?.stop();
});

/** A client that keeps the session cookie, like a browser does. */
function createClient() {
  let cookie = '';
  return createLyvelyClient({
    url: `${baseUrl}/rpc`,
    fetch: async (request, init) => {
      const req = new Request(request, init);
      if (cookie) req.headers.set('cookie', cookie);
      const response = await fetch(req);
      cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
      return response;
    },
  });
}

it('lets members create polls once the feature is enabled', async () => {
  const client = createClient();
  await client.core.auth.register({
    email: 'alice@polls.test',
    password: 'correct-horse-battery',
    displayName: 'Alice',
  });
  const [workspace] = await client.core.workspaces.mine();
  const wid = workspace!.id;
  const polls = client.module<typeof pollsModule>('polls');

  await expect(
    polls.create({ wid, data: { question: 'Lunch?', options: ['Pizza', 'Sushi'] } })
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await client.core.workspaces.setFeature({ wid, feature: 'polls', enabled: true });
  expect(
    await polls.create({ wid, data: { question: 'Lunch?', options: ['Pizza', 'Sushi'] } })
  ).toMatchObject({
    content: { title: 'Lunch?' },
  });
});
```

The server applies all migrations on start, so the database contains the tables of core and of your modules. Sign up
users through `auth.register`, which also creates their private workspace, and use one client per user.

:::tip
PGlite is an optional peer dependency of `@lyvely/core`. Add `@electric-sql/pglite` to the dev dependencies of your
project to use it in tests.
:::

`createLyvelyServer` also accepts `config`, e.g. to test the configuration of your module, and `policies`, e.g. to
test a project that replaces a policy. Pass `mailTransport` to capture mails instead of printing them.

## Web Tests

Tests of the web app, such as tests of composables, stores and registries, are located next to the code they test, e.g.
`live-sync.test.ts` in `packages/web/src/live`, and run with the other tests.

### Browser tests

The Playwright suite in `apps/e2e` runs separately from Vitest. From `next`, install Chromium after the initial
`pnpm install` and again when upgrading Playwright.

```bash
pnpm --filter @lyvely/e2e exec playwright install chromium
pnpm test:e2e                  # run all browser tests
pnpm test:e2e login.spec.ts    # run one file
pnpm test:e2e:ui               # open Playwright UI mode
```

The runner builds the Vue app into `apps/e2e/dist` once per run. Each worker starts the real API with a fresh
test database and an in-memory mailbox. Vite serves the build on localhost starting at port 4173 and proxies API
and WebSocket requests. You can leave the development servers running.

Use the `test` fixture from `apps/e2e/fixtures/server.ts`. Each test gets a fresh browser context. Tests in a worker
share the database, so use unique addresses and read only mail sent to that address. Use `server.client()` for
setup and perform the actions under test through the UI. To require email verification for a file, add
`test.use({ verifyEmail: true })`.

Failed tests retain a trace under `apps/e2e/test-results`. Use the trace command printed with the failure to inspect
the page, requests and actions. Traces can contain test credentials and reset links.
