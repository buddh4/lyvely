# Modules

Modules extend a Lyvely application with features, content types, procedures and user interfaces. Core features and
third-party modules use the same contract. A module is a single package, or just a folder within a project, and
consists of up to three parts:

- `shared`: Definitions used by both the server and the web app, such as permissions, features and content types.
- `server`: The module definition with its procedures, services, tables and migrations.
- `web`: The user interface of the module.

The fundamental structure of the server and shared parts of a module follows this general outline:

```
├── polls
│   ├── drizzle
│   ├── polls.service.ts
│   ├── server.ts
│   ├── shared.ts
│   ├── tables.ts
```

:::tip
The `packages/messages` package is a minimal module that is just a content type. For a module with its own procedures,
tables, configuration and tests, see `examples/polls-project`, which the examples on this page are based on.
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

export const PollsFeature = defineFeature({ id: 'polls', moduleId: POLLS_MODULE_ID, enabledByDefault: false });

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
  create: z.object({ question, options: z.array(z.string().trim().min(1).max(100)).min(2).max(10) }),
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

| Option         | Description                                                                                  |
|----------------|----------------------------------------------------------------------------------------------|
| `id`           | A unique module identifier, which is also the namespace of its procedures: `/rpc/<id>/*`.    |
| `router`       | The procedures of the module.                                                                |
| `contentTypes` | An array of content types. Their permissions and features are registered automatically.      |
| `permissions`  | An array of additional permission definitions.                                               |
| `features`     | An array of additional feature definitions.                                                  |
| `policies`     | An array of policy definitions.                                                              |
| `liveEntities` | An array of tables that clients can subscribe to.                                            |
| `config`       | A zod schema of the module's entry in `config.modules`. Use defaults so it can be omitted.   |
| `migrations`   | The absolute path of the module's migrations folder.                                         |
| `setup`        | A function that runs once on start, after the migrations, for example to subscribe to events. |

The ids `core`, `app`, `auth`, `workspaces`, `content` and `live` are reserved. The server fails to start if an id or
content type is used by more than one module.

#### Example

```typescript
import { z } from 'zod';
import {
  ContentDeletedEvent,
  contentCrud,
  contentProcedure,
  defineModule,
  findMigrations,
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
    platform.events.on(ContentDeletedEvent, async ({ db, model }) => {
      if (model.type === PollType.type) {
        await deleteVotes(db, model.id);
      }
    });
  },
});
```

The configuration of a module is set with `config.modules` of the server, for example
`modules: { polls: { allowRevote: false } }`, and is available through `platform.moduleConfig(module)`.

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

The `web` part is responsible for implementing the module's user interface, and is installed by adding it to the
`modules` option of [`LyvelyWebApp`](application.md#web). It relies on the following packages:

- `@lyvely/web`: The core web package is used for:
  - Module registration
  - Registration of menu entries
  - UI layout registrations
  - Registration of routes and guards
  - Registration of specific interfaces as content types and features, among other functionalities.
  - Provides the `LyvelyWebApp` for starting the web application.
- `@lyvely/ui`: This package contains core UI components for a seamless integration.

### Web Module

A frontend module consists of the following properties:

| Option       | Description                                             |
|--------------|---------------------------------------------------------|
| id           | A unique module identifier.                             |
| i18n         | Locale file registration.                               |
| icon         | An optional module related icon name.                   |
| dependencies | Array of dependent modules.                             |
| features     | An array of feature definitions.                        |
| permissions  | An array of permission definitions.                     |
| routes       | An array of `RouteRecordRaw` or function returning one. |
| init         | An initializer function for manual installation logic.  |
| install      | Can be used to install vue app extensions and plugins.  |

Content types are registered in `init` with `registerContentType`, which takes the content type of the `shared` part.
Its `definition` provides the type, the feature and the form schemas, so the web part only adds how the type is shown.
The following example shows the web module of the messages module:

```typescript
export default () => {
  return {
    id: MESSAGES_MODULE_ID,
    permissions: MessagePermissions,
    i18n: {
      base: (locale: string) => import(`./locales/base.${locale}.json`),
    },
    init: () => {
      registerContentType({
        definition: MessageType,
        moduleId: MESSAGES_MODULE_ID,
        name: translation('messages.content.name'),
        icon: 'stream',
        meta: {
          isCollaborative: false,
        },
        interfaces: {
          upsert: {
            createModel: (init) => ({ text: init?.text ?? init?.title ?? '' }),
            editModel: (message) => ({ text: message.content.text ?? '' }),
            component: () => import('./components/UpsertMessageModal.vue'),
          },
          stream: {
            entryOptions: {
              layout: StreamEntryLayout.Message,
            },
            details: () => import('./components/MessageDetails.vue'),
          },
        },
      });
    },
  } as IModule;
};
```

Content is a plain object of the type `ContentModel`, or `ModelOf<typeof PollType>` for a specific type. `createModel`
and `editModel` return the plain form of new and existing content. The form is validated against the `create` or
`update` schema of the definition and sent as the `data` of the module's procedures, which `useContentUpsertModal`
handles for the modal component:

```typescript
const { isCreate, showModal, model, validator, submit, status } = useContentUpsertModal<typeof PollType>(props, emit);
```

:::info
The web app is still being moved to the new API. Web modules therefore still use the `IFeature` and `IPermission`
definitions re-exported by `@lyvely/web`, not the definitions of the `shared` part. To call other procedures of a
module, use `v2().module<typeof pollsModule>('polls')`, which is also exported by `@lyvely/web`.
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
