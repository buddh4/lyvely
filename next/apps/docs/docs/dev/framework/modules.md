# Modules

Modules extend a Lyvely application with features, content types, procedures and user interfaces. Core features and
third-party modules use the same contract. A module is a single package, or just a folder within a project, and
consists of up to three parts:

- `shared`: Definitions used by both the server and the web app, such as permissions, features and content types.
- `server`: The module definition with its procedures, services, tables and migrations.
- `web`: The user interface of the module.

A module package exports each part separately, as `./shared`, `./server` and `./web`, and follows this general outline:

```
├── tasks
│   ├── drizzle
│   ├── src
│   │   ├── server
│   │   ├── shared
│   │   ├── web
│   ├── drizzle.config.ts
│   ├── package.json
```

```json title=package.json
{
  "exports": {
    "./shared": "./src/shared/index.ts",
    "./server": "./src/server/index.ts",
    "./web": "./src/web/index.ts"
  }
}
```

Within a project, a module can also be a folder with files such as `shared.ts`, `server.ts`, `tables.ts` and a
`drizzle` folder, as in `examples/polls-project`.

:::tip
The `packages/messages` package is a minimal module that is just a content type. `packages/tasks` is a complete module
with all three parts. For a server module with its own procedures, tables, configuration and tests in a project outside
of the monorepository, see `examples/polls-project`, which the server examples on this page are based on.
:::

:::note
The following section outlines the fundamental structure and responsibilities of these parts. Detailed instructions for
implementing various aspects of a module are provided later in this documentation.
:::

## Shared Part

The `shared` part contains everything both sides need to agree on. It only depends on `@lyvely/core/shared` and must
not contain any server code, since it is also imported by clients:

```typescript
import { z } from 'zod';
import { defineContentType, defineFeature, definePermission } from '@lyvely/core/shared';

export const POLLS_MODULE_ID = 'polls';

export const PollsFeature = defineFeature({
  id: 'polls',
  moduleId: POLLS_MODULE_ID,
  enabledByDefault: false,
});

export const CreatePollPermission = definePermission({
  id: 'polls.create',
  moduleId: POLLS_MODULE_ID,
  default: 'member',
  min: 'admin',
  max: 'member',
});

const question = z.string().trim().min(3).max(300);

export const PollType = defineContentType({
  type: 'poll',
  config: z.object({ options: z.array(z.object({ id: z.string(), label: z.string() })) }),
  state: z.object({}),
  create: z.object({
    question,
    options: z.array(z.string().trim().min(1).max(100)).min(2).max(10),
  }),
  update: z.object({ question }),
  permissions: { create: CreatePollPermission },
  feature: PollsFeature,
  build: (input) => ({
    title: input.question,
    config: { options: input.options.map((label, index) => ({ id: `o${index + 1}`, label })) },
    state: {},
  }),
  applyUpdate: (_current, input) => ({ title: input.question }),
});
```

The shared part is responsible for:

- Input schemas of content types and procedures, using [zod](https://zod.dev)
- Model types, for example `ModelOf<typeof PollType>`
- Types of custom live events
- [Permissions definitions](permissions.md)
- [Features definitions](features.md)

## Server Part

The `server` part implements the backend logic of the module and exports its definition, which is created with
`defineModule` from `@lyvely/core/server`. A module is installed by adding it to the `modules` option of
[`createLyvelyServer`](application.md#api).

### Server Module

`defineModule` accepts the following options:

| Option         | Description                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------- |
| `id`           | A unique module identifier, which is also the namespace of its procedures: `/rpc/<id>/*`.     |
| `router`       | The procedures of the module.                                                                 |
| `contentTypes` | An array of content types. Their permissions and features are registered automatically.       |
| `permissions`  | An array of additional permission definitions.                                                |
| `features`     | An array of additional feature definitions.                                                   |
| `policies`     | An array of policy definitions.                                                               |
| `liveEntities` | An array of tables that clients can subscribe to.                                             |
| `config`       | A zod schema of the module's entry in `config.modules`. Use defaults so it can be omitted.    |
| `migrations`   | The absolute path of the module's migrations folder.                                          |
| `setup`        | A function that runs once on start, after the migrations, for example to subscribe to events. |

The ids `core`, `app`, `auth`, `workspaces`, `content` and `live` are reserved. The server fails to start if an id or
content type is used by more than one module.

#### Example

```typescript
import { z } from 'zod';
import {
  content,
  contentCrud,
  contentProcedure,
  defineModule,
  findMigrations,
  tableEvent,
} from '@lyvely/core/server';
import { POLLS_MODULE_ID, PollType, PollsFeature, VotePollPermission } from './shared';
import { countVotes, deleteVotes, findVote } from './polls.service';

export const pollsModule = defineModule({
  id: POLLS_MODULE_ID,
  contentTypes: [PollType],
  permissions: [VotePollPermission],
  features: [PollsFeature],
  config: z.object({ allowRevote: z.boolean().default(true) }),
  migrations: findMigrations(import.meta.url),

  router: {
    // Generic create, update, delete, get and list procedures
    ...contentCrud(PollType),

    results: contentProcedure(PollType, 'read', {}).handler(async ({ context }) => ({
      counts: await countVotes(context.db, context.content.id),
      myVote: await findVote(context.db, context.content.id, context.user.id),
    })),
  },

  setup(platform) {
    platform.events.on(tableEvent(content, 'deleted'), async ({ db, row }) => {
      if (row.type === PollType.type) {
        await deleteVotes(db, row.id);
      }
    });
  },
});
```

The configuration of a module is set with `config.modules` of the server, for example
`modules: { polls: { allowRevote: false } }`, and is available through `platform.moduleConfig(module)`.

### Events

Modules react to each other through `platform.events`. An event is defined once with `defineEvent<Payload>(id)` and
handled with `platform.events.on(event, handler)`, usually in `setup`. Events are emitted in one of two ways:

| Call                                                             | Handlers run                                                     | A failing handler                                      |
| ---------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------ |
| `emit(event, payload)`                                           | Concurrently (typically after a change was committed).           | Is logged and doesn't affect the change or the others. |
| `emit(event, payload, { sequential: true, throwOnError: true })` | One after another (e.g. inside a transaction carrying `db: tx`). | Aborts remaining handlers and propagates the error.    |

Table-level CRUD events can be subscribed to on demand with `tableEvent(table, action)` (`'created'`, `'updated'`, or
`'deleted'`) and emitted through `tableCrud` / `crudTransaction`. Handlers receive `{ db, row, actor, afterCommit }`
inside the transaction so DB cleanups roll back on failure, and can schedule post-commit side effects (notifications,
emails, live publishes) via `afterCommit((db) => ...)`:

```typescript
platform.events.on(tableEvent(memberGroups, 'deleted'), async ({ db, row }) => {
  await removeGroupFromPolls(db, row.id);
});
```

### Procedures and Services

Procedures handle the input, access checks and the response shape. They do not access the database themselves, but call
service functions, which take `db` as their first argument:

```typescript
export async function findVote(db: Db, cid: string, uid: string): Promise<string | null> {
  const [vote] = await db
    .select({ optionId: pollVotes.optionId })
    .from(pollVotes)
    .where(and(eq(pollVotes.cid, cid), eq(pollVotes.uid, uid)))
    .limit(1);
  return vote?.optionId ?? null;
}
```

A service that can fail for expected reasons returns a `Result` created with `ok(value)` or `fail('reason')`. The
procedure maps every reason to an error with `unwrapOrThrow`, and clients receive the reason as `error.data.reason`:

```typescript
unwrapOrThrow(await castVote(context.db, vote, allowRevote), {
  already_voted: { code: 'CONFLICT', message: 'Already voted' },
});
```

Clients call the procedures of a module through a client that is typed from the module, using a type-only import:

```typescript
import { createLyvelyClient } from '@lyvely/core/client';
import type { pollsModule } from './server';

const client = createLyvelyClient({ url: '/rpc' });
const polls = client.module<typeof pollsModule>('polls');
const { counts } = await polls.results({ wid, cid });
```

### Database

Tables are defined with [Drizzle](https://orm.drizzle.team) in a file such as `tables.ts`. Migrations are generated with
`drizzle-kit`, using a `drizzle.config.ts` that only covers the tables of your own modules:

```typescript
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/modules/polls/tables.ts'],
  out: './src/modules/polls/drizzle',
});
```

`findMigrations(import.meta.url)` finds the nearest `drizzle` folder above the module file, so it works from the sources
and from a built package. The migrations of a module are tracked in a separate table and run after those of core.

### Testing

`createTestDatabase` from `@lyvely/core/testing` provides a fresh database for a test run, which can be passed to the
`database` option of `createLyvelyServer`. It uses in-process PGlite, or a throwaway PostgreSQL database if
`TEST_DATABASE_URL` is set. PGlite is an optional peer dependency.

## Web Part

The `web` part implements the user interface of the module and exports a function returning its web module. It is
installed by adding it to the `modules` option of [`LyvelyWebApp`](application.md#web). It relies on the following
packages, which modules list as peer dependencies:

- `@lyvely/web`: The core web package is used for:
  - Module registration
  - Registration of routes, layouts and content types
  - The typed API client
  - Provides the `LyvelyWebApp` for starting the web application.
- `@lyvely/ui`: This package contains core UI components and the menu registry.

The web part also imports the module's own `shared` part, and its `server` part as a type only, to get a typed client.

### Web Module

A frontend module consists of the following properties:

| Option       | Description                                             |
| ------------ | ------------------------------------------------------- |
| id           | A unique module identifier.                             |
| i18n         | Locale file registration.                               |
| icon         | An optional module related icon name.                   |
| dependencies | Array of dependent web modules.                         |
| routes       | An array of `RouteRecordRaw` or function returning one. |
| init         | An initializer function for manual installation logic.  |
| install      | Can be used to install vue app extensions and plugins.  |

Features and permissions are not registered by the web module. The web app receives the enabled features and the
granted permissions of a workspace from the server, and routes and menu entries refer to features by their id.

The following example shows a shortened version of the web module of the tasks module:

```typescript title=packages/tasks/src/web/index.ts
import { registerMenuEntry } from '@lyvely/ui';
import {
  LAYOUT_WORKSPACE,
  MENU_WORKSPACE_DRAWER,
  registerContentType,
  t,
  translation,
  workspacePath,
  type IModule,
} from '@lyvely/web';
import { CalendarInterval } from '@lyvely/dates';
import { UserStrategy } from '@lyvely/core/shared';
import { calendarPlanModule } from '@lyvely/calendar-plan/web';
import { TASKS_MODULE_ID, TasksFeature, TaskType, type TaskModel } from '../shared';

export const tasksModule = (): IModule => ({
  id: TASKS_MODULE_ID,
  icon: 'task',
  dependencies: [calendarPlanModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
  routes: [
    {
      name: 'Tasks',
      path: workspacePath('/tasks'),
      meta: {
        feature: TasksFeature.id,
        layout: LAYOUT_WORKSPACE,
        title: () => t('tasks.title'),
      },
      component: () => import('./components/TasksView.vue'),
    },
  ],
  init: () => {
    registerMenuEntry(MENU_WORKSPACE_DRAWER, {
      id: 'workspace-tasks',
      moduleId: TASKS_MODULE_ID,
      text: 'tasks.title',
      sortOrder: 1520,
      feature: TasksFeature.id,
      icon: 'task',
      to: { name: 'Tasks' },
    });

    registerContentType({
      definition: TaskType,
      moduleId: TASKS_MODULE_ID,
      name: translation('tasks.name'),
      icon: 'task',
      route: { name: 'Tasks' },
      interfaces: {
        upsert: {
          createModel: (init) => ({
            title: init?.title ?? '',
            text: init?.text ?? '',
            interval: init?.interval ?? CalendarInterval.Daily,
            score: 1,
            userStrategy: UserStrategy.Shared,
          }),
          editModel: (task: TaskModel) => ({
            title: task.content.title ?? '',
            text: task.content.text ?? '',
            interval: task.config.interval,
            score: task.config.score,
            userStrategy: task.config.userStrategy,
          }),
          component: () => import('./components/UpsertTaskModal.vue'),
        },
        stream: {
          details: () => import('./components/TaskDetails.vue'),
        },
      },
    });
  },
});
```

`registerContentType` takes the content type definition of the `shared` part, which provides the type, its feature
and the schemas that the create and edit forms are validated against. `createModel` and `editModel` return the initial
form values.

### Calling Procedures

The `v2` function of `@lyvely/web` returns the API client of the web app. Use it with a type-only import of your server
module to get a client for its procedures:

```typescript title=packages/tasks/src/web/tasks.store.ts
import { v2 } from '@lyvely/web';
import type { tasksModule } from '../server';
import { TASKS_MODULE_ID } from '../shared';

export const useTasksClient = () => v2().module<typeof tasksModule>(TASKS_MODULE_ID);
```

:::info
The Tailwind configuration of the web app must include the sources of the module's web part, for example
`'../../packages/tasks/src/web/**/*.{vue,ts}'`, otherwise the styles of its components are missing. As `@lyvely/web` is
not published yet, modules with a web part must live in the monorepository, see [Web](application.md#web).
:::

#### Module `init`

The `init` function can be used to manually initialize aspects of your module as for example registering menu entries,
content types or svg icons.

:::warning
The `init` function is called right before creating the vue application, which means you should not
use any pinia stores directly within this function. (This may change in the future.)
:::

:::tip
Please refer to the [i18n guide](i18n.md) for information about handling locales and translations in the frontend.
:::
