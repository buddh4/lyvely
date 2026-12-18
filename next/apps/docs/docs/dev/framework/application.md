# Application

Lyvely is composed of two applications: a server and a web app. The server stores its data in PostgreSQL and exposes
its API as [oRPC](https://orpc.dev) procedures over HTTP and WebSocket. The web app is a Vue application that talks to
the server through these procedures. This guide outlines the steps to manually configure and run a custom Lyvely
platform.

:::tip
The Lyvely monorepository contains the default distribution in `apps/server` and `apps/web`. For a server project
outside of the monorepository that adds its own module, see `examples/polls-project`.
:::

## API

To start a Lyvely API instance, create a server with `createLyvelyServer` from the `@lyvely/core/server` package and
call `start`. Below is an example of how to bootstrap the server:

```typescript
import { createLyvelyServer } from '@lyvely/core/server';
import { messagesModule } from '@lyvely/messages/server';

const lyvely = createLyvelyServer({
  modules: [messagesModule],
  config: {
    auth: { jwtSecret: 'CHANGEME-TO-A-LONG-RANDOM-SECRET' },
    registrationMode: 'public',
    allowedOrigins: ['http://localhost:3000'],
  },
  database: 'postgres://lyvely:lyvely@localhost:5432/lyvely',
});

const app = await lyvely.start({ port: 8080 });
console.log(`Lyvely listening on http://localhost:${app.address.port}`);
```

:::tip
The values above are placeholders. In a real project, leave out `jwtSecret` and `database`, and set the
`LYVELY_JWT_SECRET` and `DATABASE_URL` environment variables instead.
:::

`createLyvelyServer` accepts the following options:

| Option       | Description                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------- |
| `modules`    | The feature modules of the application, in dependency order. Core is always included.                                |
| `config`     | Optional server configuration, which overrides the defaults and the environment.                                     |
| `database`   | A PostgreSQL connection URL, or an existing `Database` instance. (default: `DATABASE_URL`)                           |
| `policies`   | Optional replacements for registered policies, created with `overridePolicy`.                                        |
| `staticRoot` | Folder of a built web app to serve, see [Serving the web app](#serving-the-web-app). (default: `LYVELY_STATIC_ROOT`) |
| `logger`     | A [pino](https://getpino.io) logger to use instead of one created from `config.log`.                                 |
| `env`        | The environment to read from. (default: `process.env`)                                                               |

The application merges its configuration in the following order:

1. Default configuration, which is stricter if `NODE_ENV` is set to `production`.
2. Environment variables, such as `LYVELY_JWT_SECRET`.
3. Configuration object provided by the `config` option.

For example, `contactMail` (env: `LYVELY_CONTACT_MAIL`) sets the support address the web app shows, which it receives
with `app.config`.

The `start` function accepts an optional `port` (default: `PORT` or `8080`) and `host`. It runs the following steps in order:

1. Applies the migrations of the core module, followed by the migrations of each feature module.
2. Starts watching the database for changes, which are sent to connected clients as live updates.
3. Runs the `setup` function of each module.
4. Starts listening for requests.

It returns an object containing the server `address`, the `platform`, the `db` instance and a `stop` function, which
closes the server and the database connection.

The server provides the following endpoints:

| Endpoint      | Description                                           |
| ------------- | ----------------------------------------------------- |
| `POST /rpc/*` | oRPC procedures over HTTP.                            |
| `/ws`         | The same procedures and live updates over WebSocket.  |
| `GET /health` | A health check, which responds with `{ "ok": true }`. |

:::info
By default, the web app, `/rpc` and `/ws` must share the same origin. Either let the server
[serve the web app](#serving-the-web-app) or use a reverse proxy. The development server in `apps/web` proxies both
paths. To host the web app on another origin, enable CORS with the `cors` configuration:

```typescript
config: {
  cors: { origin: ['https://app.example.com'] },
  // Only required if the web app is on another site, not just another subdomain.
  auth: { cookieSecure: true, cookieSameSite: 'none' },
}
```

Origins in `cors.origin` must match exactly and are also allowed to open a WebSocket. Browsers send the session cookie
unless `cors.credentials` is set to `false`. Set `VITE_APP_API_URL` to the URL of `/rpc` when building the web app.
:::

### Serving the web app

To serve the web app and the API from one server, build the web app and set `staticRoot` to the output folder:

```bash
pnpm --filter @lyvely/web-app build
```

```typescript
const lyvely = createLyvelyServer({
  // ...
  staticRoot: '/path/to/apps/web/dist',
});
```

Files in the folder are served as they are, and any other path responds with `index.html`, so that the web app can
handle its own routes. Dotfiles (except for `.well-known`) and symlinks leading out of the folder are not served. Paths
below `/rpc`, `/ws`, `/health` and `/assets` that do not exist respond with a 404 instead. Files in
`assets` are cached permanently, as their names contain a hash, while all other files are revalidated by the browser.

A relative `staticRoot` is resolved against the working directory, and the server fails to start if the folder does not
contain an `index.html` file.

:::info
Browsers send an `Origin` header when opening a WebSocket, so `allowedOrigins` must also contain the public origin of
the server.
:::

### HTTP, security and logging

The `http` and `log` configuration control how the server handles requests:

| Option                       | Description                                                                                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `http.tls`                   | `{ cert, key }`, paths to PEM files, to serve HTTPS directly. (env: `LYVELY_TLS_CERT`, `LYVELY_TLS_KEY`)                                                                                                        |
| `http.trustProxy`            | Read the client IP from `X-Forwarded-For`: `true`, or the number of proxies in front of the server. Only enable it behind a proxy, as clients can set the header. (default: `false`, env: `LYVELY_TRUST_PROXY`) |
| `http.compression`           | Compress responses above 1 KB with gzip or deflate. (default: `true`)                                                                                                                                           |
| `http.hsts`                  | `{ maxAge, includeSubDomains, preload }` of the `Strict-Transport-Security` header. (default: 180 days in production, otherwise off)                                                                            |
| `http.contentSecurityPolicy` | The Content Security Policy by camel-cased directive, e.g. `scriptSrc`, or `false` to leave it out. The default only allows resources of the server itself.                                                     |
| `log.level`                  | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. (default: `info`, `debug` in development, env: `LYVELY_LOG_LEVEL`)                                                                              |
| `log.pretty`                 | Readable log lines instead of JSON. (default: `true` in development)                                                                                                                                            |

All responses include common security headers, such as `X-Content-Type-Options` and `X-Frame-Options`, and the app
cannot be embedded in a frame. Extend `http.contentSecurityPolicy` if your web app loads scripts, styles or images from
other origins.

The server logs every request with its method, path, status, duration and client IP, and unexpected errors of
procedures. Modules log through `context.platform.log`, a pino logger:

```typescript
context.platform.log.warn({ cid: context.content.id }, 'Poll has no options');
```

:::info
For a complete list of configuration options, refer to the [Server Configuration Guide](../../admin/intro/server-configuration.md).
:::

## Web

To start a Lyvely Web application, create a `LyvelyWebApp` instance from the `@lyvely/web` package and call `init` with
the selector of the element to mount the app on. Below is an example of how to initialize the web application:

```typescript
import 'reflect-metadata';
import './tailwind.css';
import { LyvelyWebApp } from '@lyvely/web';
import { tasksModule } from '@lyvely/tasks/web';
import { journalsModule } from '@lyvely/journals/web';

new LyvelyWebApp({
  modules: [tasksModule(), journalsModule()],
})
  .init('#app')
  .catch((err) => console.error(err));
```

The `LyvelyWebApp` constructor accepts the following options:

| Option           | Description                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| `modules`        | An array of the [web modules](./modules.md#web-part) of additional feature modules.                   |
| `baseUrl`        | The url of the web application itself. (default: `VITE_APP_BASEURL` or `window.location.origin`)      |
| `apiUrl`         | The absolute url of the `/rpc` endpoint of the server. (default: `VITE_APP_API_URL` or `baseUrl/rpc`) |
| `fallbackLocale` | The fallback locale, either `en-us` or `de`. (default: `en-us`)                                       |
| `env`            | `production` or `development`. (default: `VITE_APP_ENV` or `production`)                              |

The urls of the WebSocket connection and of avatars are derived from `apiUrl` by replacing its `/rpc` path with `/ws`
and `/avatars`, so `apiUrl` must end with `/rpc`.

Each web module requires the server part of the same module, which is installed with the `modules` option of
`createLyvelyServer`. The core modules of the web app, such as authentication, workspaces, content and messages, are
always registered and are not part of the `modules` option. The messages screens also require the `messagesModule` on
the server.

The `init` function returns a promise for the application instance, which provides the `vueApp`, `pinia`, `i18n`,
`events` and `options` properties. If `init` is called without a selector, use `mount` to mount the app later. The
`events` emitter emits `app.init.pre`, `app.init.post`, `app.mount.pre` and `app.mount.post`.

### Environment variables

The web app is configured when it is built. Vite includes the following variables in the build, so changing them
requires a new build:

| Variable           | Description                          |
| ------------------ | ------------------------------------ |
| `VITE_APP_API_URL` | The default of the `apiUrl` option.  |
| `VITE_APP_BASEURL` | The default of the `baseUrl` option. |
| `VITE_APP_ENV`     | The default of the `env` option.     |

An option passed to the constructor takes precedence over its variable. The default distribution in `apps/web` sets
`baseUrl` and `env` itself, so only `VITE_APP_API_URL` applies there. In development, `pnpm dev:web` serves the app on
port 3000 and proxies `/rpc`, `/ws` and `/avatars` to `http://localhost:8080`, or to the url in the `LYVELY_API`
variable.

:::info
`@lyvely/web` and `@lyvely/ui` are private workspace packages that are compiled as part of the application, so a custom
web app must currently live in the monorepository. Use `apps/web` as a template: its `vite.config.ts` contains
required aliases, and its `tailwind.config.cjs` scans the sources of both packages and the web part of each installed
module for the styles they use.
:::

### PWA

Progressive Web App features are not available in this version yet. The `apps/web` application does not register a service worker, so
it provides no offline support, install prompt or update prompt.
