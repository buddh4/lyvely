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
The values above are placeholders. In a real project, load the secret and the database URL from the environment.
:::

`createLyvelyServer` accepts the following options:

| Option     | Description                                                                          |
|------------|--------------------------------------------------------------------------------------|
| `modules`  | The feature modules of the application, in dependency order. Core is always included. |
| `config`   | The server configuration, see [Configuration](#configuration).                        |
| `database` | A PostgreSQL connection URL, or an existing `Database` instance.                      |
| `policies` | Optional replacements for registered policies, created with `overridePolicy`.         |
| `staticRoot` | Folder of a built web app to serve, see [Serving the web app](#serving-the-web-app). |

The `start` function accepts an optional `port` (default: `8080`) and `host`. It runs the following steps in order:

1. Applies the migrations of the core module, followed by the migrations of each feature module.
2. Starts watching the database for changes, which are sent to connected clients as live updates.
3. Runs the `setup` function of each module.
4. Starts listening for requests.

It returns an object containing the server `address`, the `platform`, the `db` instance and a `stop` function, which
closes the server and the database connection.

The server provides the following endpoints:

| Endpoint      | Description                                         |
|---------------|-----------------------------------------------------|
| `POST /rpc/*` | oRPC procedures over HTTP.                          |
| `/ws`         | The same procedures and live updates over WebSocket. |
| `GET /health` | A health check, which responds with `{ "ok": true }`. |

:::info
The server does not send CORS headers, so the web app, `/rpc` and `/ws` must share the same origin. Either let the
server [serve the web app](#serving-the-web-app) or use a reverse proxy. The development server in `apps/web` proxies
both paths.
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
the server. Files are served without compression, so use a reverse proxy if you need it.
:::

All responses include common security headers, such as `X-Content-Type-Options` and `X-Frame-Options`, and the app
cannot be embedded in a frame. The server does not set `Strict-Transport-Security` or a Content Security Policy for
scripts, so configure these on your HTTPS reverse proxy.

### Configuration

The configuration is a plain object passed to `createLyvelyServer`, so a project decides where its values come from.
It is validated when the server is created, and invalid values throw an error.

| Option                   | Description                                                                                       |
|--------------------------|---------------------------------------------------------------------------------------------------|
| `appName`                | The name of the application. (default: `Lyvely`)                                                  |
| `docUrl`                 | Link to the documentation. (default: `https://lyvelyjs.com`)                                      |
| `registrationMode`       | Who may sign up: `public` or `none`. `invite` is accepted but behaves like `none`. (default: `none`) |
| `auth.jwtSecret`         | Required secret for signing session tokens, with at least 16 characters.                          |
| `auth.cookieName`        | The name of the session cookie. (default: `lyvely_session`)                                       |
| `auth.cookieSecure`      | Sets the `Secure` flag on the session cookie. Enable this behind HTTPS. (default: `false`)         |
| `auth.sessionTtlSeconds` | The lifetime of a session in seconds. (default: 30 days)                                          |
| `allowedOrigins`         | Origins allowed to open a WebSocket connection. (default: `[]`)                                   |
| `modules`                | Configuration per module id, validated against the `config` schema of each module. (default: `{}`) |

Requests to `/ws` without an `Origin` header, such as those from non-browser clients, are not restricted by
`allowedOrigins`.

The default distribution in `apps/server` reads its configuration from the following environment variables:

| Variable                   | Description                                                                         |
|----------------------------|-------------------------------------------------------------------------------------|
| `DATABASE_URL`             | Required PostgreSQL connection URL.                                                 |
| `PORT`                     | The port of the server. (default: `8080`)                                           |
| `LYVELY_JWT_SECRET`        | Sets `auth.jwtSecret`. Required in production.                                      |
| `LYVELY_REGISTRATION_MODE` | Sets `registrationMode`. (default: `none` in production, otherwise `public`)        |
| `LYVELY_ALLOWED_ORIGINS`   | Comma-separated list for `allowedOrigins`. (default: `http://localhost:3000`)       |
| `LYVELY_STATIC_ROOT`       | Sets `staticRoot`. By default, the web app is not served.                           |

Setting `NODE_ENV` to `production` also enables `auth.cookieSecure`.

## Web

To start a Lyvely Web application, you can initialize a `LyvelyWebApp` instance using the `@lyvely/web` package. Below is
an example of how to initialize the web application:

```typescript
new LyvelyWebApp({
  modules: [
    // Add feature modules here
  ],
})
  .init('#app')
  .catch((err) => console.error(err));
```
The `LyvelyWebApp` constructor accepts the following options:

| Option           | Description                                                                |
|------------------|----------------------------------------------------------------------------|
| `modules`        | An array of additional feature modules to include in the application.      |
| `baseUrl`        | The url of the web application itself. (default: `window.location.origin`) |
| `apiUrl`         | The url of the backend API (default: `baseUrl/api`)                        |
| `fallbackLocale` | The fallback locale (default: `en-us`                                      |
| `env`            | `production` or `development` (default: `production`)                      |


### PWA

The `@lyvely/pwa` package integrates a service worker with Progressive Web App (PWA) features, leveraging the 
[Vite PWA library](https://vite-pwa-org.netlify.app/). It can be implemented as shown in the example below:

```typescript
new LyvelyWebApp({
  baseUrl: import.meta.env.VITE_APP_BASEURL || 'http://127.0.0.1:3000',
  apiUrl: import.meta.env.VITE_APP_API_URL || 'http://127.0.0.1:8080/api'
  env: import.meta.env.VITE_APP_ENV || 'production',
  modules: [
    // Additional feature modules
    pwaModule(),
  ],
})
  .init('#app')
  .then((app: LyvelyWebApp) => {
    const updateSW = registerSW({
      onNeedRefresh() {
        app.events.emit('app.need.refresh', updateSW);
      },
      onOfflineReady() {
        app.events.emit('app.offline.ready');
      },
    });
  })
  .catch((err) => console.error(err));
```
