# Live

Lyvely keeps the web app up to date in real time over a single WebSocket connection to `/ws`. It provides two
mechanisms:

- **Live sync:** clients subscribe to entities, such as content, workspaces or the signed-in user, and the server
  pushes every change of a matching row. Content and its procedures need no further code for this.
- **Live events:** modules publish their own events to the members of a workspace or to a single user, e.g. that
  someone voted in a poll.

## Live Sync

### Subscribing to Entities

In the web app, `useLiveEntities` subscribes to the entities matching a subscription and keeps them up to date. A
subscription names an entity, a scope with its params and an optional filter:

```typescript
const { entities, ready, error, resyncs } = useLiveEntities(() => ({
  entity: 'content',
  scope: 'workspace',
  params: { wid: workspaceId.value },
  filter: [{ id: visibleIds.value }],
}));
```

Reactive subscriptions resubscribe when they change, and the subscription ends with the component or effect scope
that created it. Unless `snapshot` is `false`, the subscription first loads all matching rows; without a snapshot, it
only delivers rows created or changed from now on:

```typescript
// New root entries of a stream
const { entities: incoming } = useLiveEntities(() => ({
  entity: 'content',
  scope: 'workspace',
  params: { wid: workspaceId.value },
  filter: [{ parentId: null }],
  snapshot: false,
}));
```

`useLiveUser` and `useLiveWorkspaces` return the signed-in user and their workspaces, which are synced for every
signed-in user.

The core module provides the following entities:

| Entity                 | Scopes              | Description                                                                              |
| ---------------------- | ------------------- | ---------------------------------------------------------------------------------------- |
| `content`              | `workspace`         | Content of all types in a workspace.                                                     |
| `workspaces`           | `mine`, `workspace` | The workspaces of the user, or a single workspace, with the user's role and permissions. |
| `member_groups`        | `workspace`         | The member groups of a workspace.                                                        |
| `member_group_members` | `workspace`         | The members of these groups.                                                             |
| `users`                | `me`                | The signed-in user.                                                                      |

### Filters

Filters are written in disjunctive normal form over the filterable fields of an entity: the outer array is OR, the
fields within a clause are AND, and array values mean IN. For example, `[{ id: [a, b], type: 'message' }, { id: c }]`
matches the messages `a` and `b`, and `c`. An omitted filter, or `[{}]`, matches the whole scope, while `[]` and
`{ id: [] }` match nothing. Snapshots are limited to 1000 rows.

### How Changes Are Delivered

Triggers of the live tables notify the server about every change. For each change, the server checks the subscriptions
of the affected workspace and sends the row only to the sessions that may see it and whose filter matches:

- `sync.upsert` when a row was created or changed and matches the subscription
- `sync.remove` when a row no longer matches, e.g. because it was deleted, filtered out or is no longer visible
- `sync.resync` when changes may have been missed, e.g. after a reconnect; subscriptions without a snapshot reload
- `sync.closed` when access was lost, e.g. because a membership was removed

A workspace model is the viewer's: its `role`, `permissions` and `groupIds` change when their membership, their member
groups or the workspace's settings change. The web app keeps the active workspace live this way, see
[Web Access](./access.md#web-access).

Users who cannot see a row learn nothing about its changes. The client keeps one reactive object per entity, shared by
all subscriptions that contain it. Signing in or out clears all synced data.

:::info
Every server listens to the database itself and serves its own sessions, so live sync works with several servers.
:::

### Making a Table Live

A module can make its own tables live. First, declare the entity in the `LiveEntities` interface of
`@lyvely/core/shared`, which types its model, its filterable fields and its scopes with their params:

```typescript title=src/modules/notes/shared.ts
declare module '@lyvely/core/shared' {
  interface LiveEntities {
    notes: {
      model: NoteModel;
      filterable: 'id' | 'wid' | 'title';
      scopes: { workspace: { wid: string } };
    };
  }
}
```

Then define the entity with `defineLiveEntity` and list it in the `liveEntities` option of the server module:

```typescript title=src/modules/notes/server.ts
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

`where` and `matches` express the same condition: `where` in SQL for snapshots, and `matches` in memory for changes,
where it only sees the access columns. Finally, add a trigger to a migration of the module, whose payload contains
`id` and every access column, keyed by property:

```sql
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE ON notes
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities', '{"id":"id","wid":"wid","visibility":"visibility"}', 'deleted_at'
);
```

The third argument names a soft-delete column. Keep payloads to identifiers and access columns, since PostgreSQL
limits notifications to 8000 bytes.

## Live Events

### Workspace Events

Workspace events are sent to all subscribers of a workspace whose role is at least as privileged as the event's
`visibility`. The `kind` of an event is prefixed with the module id:

```typescript
export interface PollVotedEvent extends WorkspaceLiveEvent {
  kind: 'polls.voted';
  cid: string;
  counts: Record<string, number>;
}

context.platform.live.publishWorkspaceEvent<PollVotedEvent>({
  kind: 'polls.voted',
  wid: context.workspace.id,
  cid: context.content.id,
  visibility: roleOfLevel(context.content.visibility),
  counts,
});
```

Use the visibility of the content an event is about, so that users who cannot see the content do not receive it.

### User Events

User events are only delivered to a single user, e.g. for changes to their own data:

```typescript
context.platform.live.publishUserEvent<TaskUserStateEvent>({
  kind: 'tasks.userState',
  uid: context.user.id,
  wid: context.workspace.id,
  state,
});
```

### Listening to Events

In the web app, the live store subscribes to the active workspace and the signed-in user. Listen to events by module
id and event name, which is the `kind` without the module prefix:

```typescript
const live = useLiveStore();
live.on('polls', 'voted', (event: PollVotedEvent) => {
  // Update your store or view state here
});
```

:::warning
Live events are delivered by the server that published them, so with several servers, only the clients connected to
that server receive them.
:::
