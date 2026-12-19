---
sidebar_position: 1
---

# Content

The content API is a fundamental part of Lyvely, enabling modules to add their own content types, such as messages,
tasks or polls. Content of all types shares the same storage, stream, access rules and live updates, so a content type
only defines what is special about it. This page explains the content API by implementing a poll content type.

Like other modules, our polls module consists of a `shared`, a `server` and a `web` part, see [Modules](modules.md).

## Content Type

A content type is defined in the `shared` part with `defineContentType`. It describes how the content of the type is
created and updated, and which permission and feature it requires:

```typescript title=src/modules/polls/shared.ts
import { z } from 'zod';
import {
  defineContentType,
  definePermission,
  defineFeature,
  type ModelOf,
} from '@lyvely/core/shared';

export const POLLS_MODULE_ID = 'polls';

export const PollsFeature = defineFeature({
  id: 'polls',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  enabledByDefault: false,
});

export const CreatePollPermission = definePermission({
  id: 'polls.create',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  default: 'member',
  min: 'admin',
  max: 'member',
});

export interface PollOption {
  id: string;
  label: string;
}

const question = z.string().trim().min(3).max(300);

export const PollType = defineContentType({
  type: 'poll',
  config: z.object({ options: z.array(z.object({ id: z.string(), label: z.string() })) }),
  state: z.object({ closed: z.boolean() }),
  create: z.object({
    question,
    options: z.array(z.string().trim().min(1).max(100)).min(2).max(10),
  }),
  update: z.object({ question }),
  permissions: { create: CreatePollPermission },
  feature: PollsFeature,
  build: (input) => ({
    title: input.question,
    config: {
      options: input.options.map((label, index): PollOption => ({ id: `o${index + 1}`, label })),
    },
    state: { closed: false },
  }),
  applyUpdate: (_current, input) => ({ title: input.question }),
});

export type PollModel = ModelOf<typeof PollType>;
```

The data of a content is divided into the following parts:

| Part     | Description                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| `title`  | An optional title, shown in the stream and in lists.                                                              |
| `text`   | An optional text, e.g. the description of a task or the text of a message, supporting Markdown.                   |
| `config` | The type-specific configuration, which usually changes through updates, e.g. the options of a poll.               |
| `state`  | The type-specific state shared by all users, which changes through domain actions, e.g. whether a poll is closed. |

`build` maps the validated input of `create` to these parts, and `applyUpdate` maps the input of `update` to the parts
it changes. Content types should not add further fields, so that all content can be stored, listed and moved the same
way.

:::tip
Per-user data, such as the votes of a poll, does not belong in `config` or `state`. Store it in a separate table that
references the content, see [Database](database.md#tables).
:::

For all properties of a content type and the `ContentModel` clients receive, see
[Models & Schemas](models.md#content-types).

## Storage

Content of all types is stored in the core `content` table. Besides the parts above, it stores the following data,
which clients receive in the `meta` of the content model:

| Data         | Description                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `wid`        | The workspace the content belongs to.                                                             |
| `type`       | The content type.                                                                                 |
| `createdBy`  | The author of the content.                                                                        |
| `visibility` | The least privileged workspace role that may see the content, `member` by default.                |
| `parentId`   | The content this content replies to, if any. `childCount` counts the replies.                     |
| `tagIds`     | The tags of the content.                                                                          |
| `archivedAt` | Archived content stays readable, but only shows up in the stream when asked for archived content. |
| `deletedAt`  | Content is deleted softly and is no longer listed or returned afterwards.                         |
| `streamSort` | The sort key of the workspace stream.                                                             |
| `sortOrder`  | The position within lists sorted by hand, e.g. the interval of a calendar plan.                   |

## Content Procedures

### CRUD Procedures

`contentCrud(type)` generates the following procedures for a content type, which check the type's feature, its create
permission, the visibility of the content and the content policies:

| Procedure | Input                                 | Description                                         |
| --------- | ------------------------------------- | --------------------------------------------------- |
| `create`  | `{ wid, parentId?, data, tagNames? }` | Creates content from `data`, validated by `create`. |
| `update`  | `{ wid, cid, data, tagNames? }`       | Updates content with `data`, validated by `update`. |
| `delete`  | `{ wid, cid }`                        | Deletes content softly.                             |
| `get`     | `{ wid, cid }`                        | Returns content of the type.                        |
| `list`    | `{ wid, before?, limit? }`            | Lists visible content of the type, newest first.    |

Tag names that do not exist yet are created for users with the `tags.manage` permission and left out for others.

```typescript title=src/modules/polls/server.ts
export const pollsModule = defineModule({
  id: POLLS_MODULE_ID,
  contentTypes: [PollType],
  router: {
    ...contentCrud(PollType),
    // Domain procedures...
  },
});
```

The core module provides further procedures for content of all types: `content.stream` pages through the stream of a
workspace, `content.get` returns any visible content, and `content.archive` and `content.restore` archive and restore
content for users who may write it.

### Domain Procedures

Further procedures of a content type, such as closing a poll, are based on `contentProcedure`, which loads the content
and checks the access for the given action, see [Procedures](procedures.md#content-procedures). Use `setContentParts`
to change the parts of the content, which also notifies event handlers and live clients:

```typescript title=src/modules/polls/server.ts
close: contentProcedure(PollType, 'write', {}).handler(({ context }) =>
  setContentParts(context, context.content, { state: { closed: true } })
),
```

### Content Events

Content writes run through `crudTransaction` and emit `tableEvent(content, 'created' | 'updated' | 'deleted')` inside
the transaction. Handlers receive `{ db, row, actor, afterCommit }` — run database cleanups directly on `db` so they
succeed or roll back together with the write, and wrap post-commit side effects (like notifications or emails) in
`afterCommit((db) => ...)`:

```typescript title=src/modules/polls/server.ts
setup(platform) {
  // Content is deleted softly, so foreign keys don't cascade.
  platform.events.on(tableEvent(content, 'deleted'), async ({ db, row }) => {
    if (row.type === PollType.type) {
      await deleteVotes(db, row.id);
    }
  });
},
```

### Live Updates

Changes made by the content procedures, `setContentParts` and the core procedures reach all clients that see the
content through [live updates](live.md), without further code.

## Content Web

### Content Registration

The web part registers the user interface of a content type with `registerContentType`, usually in the `init` function
of its web module:

```typescript title=src/modules/polls/web/index.ts
registerContentType({
  definition: PollType,
  moduleId: POLLS_MODULE_ID,
  name: translation('polls.name'),
  icon: 'poll',
  interfaces: {
    upsert: {
      // Text entered in the stream's input arrives as the title of the new content.
      createModel: (init) => ({ question: init?.title ?? '', options: ['', ''] }),
      editModel: (poll: PollModel) => ({ question: poll.content.title ?? '' }),
      component: () => import('./components/UpsertPollModal.vue'),
    },
    stream: {
      details: () => import('./components/PollDetails.vue'),
    },
  },
});
```

`registerContentType` supports the following options:

| Option       | Description                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------- |
| `definition` | The content type of the `shared` part, which provides the type, its feature and its schemas. |
| `moduleId`   | The id of the module.                                                                        |
| `name`       | A translatable name of the content type.                                                     |
| `icon`       | An optional icon, used by stream entries without message layout. (default: the module icon)  |
| `route`      | The home route of the content type, if any.                                                  |
| `meta`       | Further information about the content type, e.g. whether it is collaborative.                |
| `interfaces` | The components and forms of the content type, see below.                                     |

### Create and Edit Content

The `upsert` interface defines how content of the type is created and edited:

- `createModel` returns the initial form of new content, e.g. with the text the user already entered in the stream.
- `editModel` returns the form of existing content.
- `component` is the modal used for both, or `createComponent` and `editComponent` for separate modals. Alternatively,
  `upsertRoute` opens a route instead of a modal.

The forms are validated against the `create` and `update` schemas of the content type and sent as the `data` of the
`create` and `update` procedures. A modal uses `useContentUpsertModal`, which provides the form model, its validator
and the submit function:

```html title=src/modules/polls/web/components/UpsertPollModal.vue
<script lang="ts" setup>
  import { computed } from 'vue';
  import {
    ContentEditModalEmits,
    TagPicker,
    useContentUpsertModal,
    type ICreateContentInitOptions,
  } from '@lyvely/web';
  import { LyFormModel, LyModal, LyTextField } from '@lyvely/ui';
  import type { PollModel, PollType } from '../../shared';

  export interface IProps {
    modelValue: boolean;
    content?: PollModel;
    type: string;
    initOptions?: ICreateContentInitOptions;
  }

  const props = defineProps<IProps>();
  const emit = defineEmits(ContentEditModalEmits);

  const { isCreate, showModal, model, validator, submit, status } = useContentUpsertModal<
    typeof PollType
  >(props, emit);
  const modalTitle = computed(() => (isCreate.value ? 'polls.create.title' : 'polls.edit.title'));
</script>

<template>
  <ly-modal v-model="showModal" :title="modalTitle" @submit="submit" @cancel="$emit('cancel')">
    <ly-form-model v-model="model" :validator="validator" :status="status" label-key="polls.fields">
      <ly-text-field property="question" :required="true" />
      <tag-picker v-model="model.tagNames" option-key="name" />
    </ly-form-model>
  </ly-modal>
</template>
```

### Stream Entries

Content shows up in the stream of its workspace. The `stream` interface changes how:

| Option         | Description                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `entryOptions` | Options of the default stream entry, e.g. `layout: StreamEntryLayout.Message` to show it like a message. |
| `entry`        | A custom stream entry component, which receives the content as `model`.                                  |
| `details`      | A custom component for the details view of the content, which receives the content as `model`.           |

## Content Access

Reading content requires a workspace role at least as privileged as its visibility. Creating content requires the
create permission of its type, and changing or deleting content is decided by the content policies, whose default
checks are the `content.write` and `content.delete` content permissions. See [Access Control](access.md),
[Permissions](permissions.md#content-permissions) and [Policies](policies.md#core-policies).

## Planned content features

A well-thought-out content schema and API opens the door to a range of extended interconnected features, including:

- **Additional Content Types**: Such as issues and events, expanding the variety of content your platform can handle.
- **Content Versioning**: The segregation of content into different parts lays the foundation for a future content
  versioning feature.
- **User Assignments**: This core content feature enables the assignment of any content type to a user, who then has
  the `assignee` content role.
- **Scheduling**: Adding an optional scheduling feature to all content types, facilitating the inclusion of any content
  within a calendar.
- **Content Duplication**: Allowing users to duplicate any kind of content for ease of use and replication.
- **Content Transformation**: Easily transforming content types, such as converting simple messages into tasks, issues,
  or events.
