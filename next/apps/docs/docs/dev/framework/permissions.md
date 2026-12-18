# Permissions

Lyvely provides a unified, role-based permissions system that encompasses three types of permissions:

- **Global Permissions:** These permissions apply across the entire platform and are not associated with any specific
  workspace.
- **Workspace Permissions:** These permissions define what actions users can perform within a specific workspace.
- **Content Permissions:** These permissions regulate the permissions of a user in a content context.

:::warning
**User Permissions** between users and permissions for **user groups** are not yet implemented.
:::

## Overview

All permission types work the same way. Each type has its own set of roles, ordered from most to least privileged, and
the permission system evaluates the role of a user in relation to a global, workspace or content context:

| Type        | Role of the user                                                            | Configured by                                                    |
| ----------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `global`    | Their global role, or `visitor` if they are not signed in.                  | The server configuration                                         |
| `workspace` | Their role in the workspace.                                                | The workspace settings and the server configuration              |
| `content`   | Their role on the content, see [Content Permissions](#content-permissions). | The content, the workspace settings and the server configuration |

A permission is granted to a role and to all roles with more privileges. The role is taken from the first of these
that sets one: the overrides of the content, for content permissions; the settings of the workspace, for workspace and
content permissions; the `permissions` of the server configuration; and finally the default of the permission
definition.

Permissions are checked on the server. The web app receives the global permissions of the signed-in user, the workspace
permissions of the user in the active workspace and the roles of the content permissions, so it can hide actions the
user is not allowed to perform without asking the server.

## Permission Definition

Permissions are defined in the `shared` part of a module with `definePermission` from `@lyvely/core/shared`, which
supports the following properties:

| Field         | Description                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `id`          | A unique permission ID, prefixed with the module ID.                                                  |
| `moduleId`    | The ID of the module exporting the permission.                                                        |
| `type`        | The type of permission: `global`, `workspace` or `content`.                                           |
| `name`        | An optional translatable permission name used in the permission settings.                             |
| `description` | An optional translatable permission description used in the permission settings.                      |
| `default`     | The default role assigned to this permission, subject to configuration overrides.                     |
| `min`         | Roles at least this privileged always keep the permission. (default: the most privileged role)        |
| `max`         | No role less privileged than this can be granted the permission. (default: the least privileged role) |

The roles of `default`, `min` and `max` are checked against the roles of the permission's type.

#### Example:

Let's take a practical example to illustrate how permissions work. We'll define a `VotePollPermission`, which has
specific constraints:

```typescript title=src/modules/polls/shared.ts
import { definePermission } from '@lyvely/core/shared';

export const VotePollPermission = definePermission({
  id: 'polls.vote',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  name: 'polls.permissions.vote.name',
  description: 'polls.permissions.vote.description',
  default: 'member',
  min: 'moderator',
  max: 'user',
});
```

In this example, we defined a `VotePollPermission` that is always granted to moderators and can be granted up to the
role `user`. By default, each `member` has this permission, allowing them to vote. The `max` restriction was chosen in
this example because visitors are not allowed to vote. `definePermission` throws an error if the `default` role is
outside of `min` and `max`.

## Permission Registration

To make a permission functional, add it to the `permissions` option of your [server module](modules.md#server-module).
The create permission of a content type, which is a workspace permission, is registered automatically with the
content type:

```typescript title=src/modules/polls/server.ts
export const pollsModule = defineModule({
  id: POLLS_MODULE_ID,
  contentTypes: [PollType],
  permissions: [VotePollPermission],
  // Other options...
});
```

The server fails to start if two different permissions use the same id.

## Checking Permissions

In most cases, permission checks in the backend are part of the procedure definition. `requirePermission` checks a
permission of any type, using the context loaded by the middleware before it:

- Global permissions need no further middleware.
- Workspace permissions must run after `requireWorkspace`, which loads the workspace and the user's role in it.
- Content permissions must run after `requireContent` or within a `contentProcedure`, which load the content.

```typescript
import { z } from 'zod';
import { authedProcedure, requirePermission, requireWorkspace } from '@lyvely/core/server';
import { zId } from '@lyvely/core/shared';

const myProcedure = authedProcedure
  .input(z.object({ wid: zId }))
  .use(requireWorkspace(), (input) => input.wid)
  .use(requirePermission(MyWorkspacePermission))
  .handler(async ({ context }) => {
    // Some business logic
  });
```

:::tip
`requireWorkspace` also accepts a fixed role, e.g. `requireWorkspace('member')`. Prefer `requirePermission`, so that
access can be configured.
:::

To check a permission manually, use `can` with the context of a procedure. TypeScript ensures that the context
contains a workspace or content for workspace and content permissions:

```typescript
if (can(context, MyContentPermission)) {
  // ...
}
```

`requireAnyPermission` requires at least one of several permissions of the same type, e.g.
`requireAnyPermission([MyPermissionA, MyPermissionB])`. Chain `requirePermission` to require all of them.

## Global Permissions

Global permissions encompass platform-wide user permissions and are associated with the following roles:

| Role          | Description                         |
| ------------- | ----------------------------------- |
| **Admin**     | Global platform admin.              |
| **Moderator** | Global platform moderator.          |
| **User**      | Any "normal" authenticated user.    |
| **Visitor**   | Non-authenticated platform visitor. |

The global role of a user is stored with the user, and new users have the role `user`. Users whose email is listed in
the `admins` configuration (env: `LYVELY_ADMIN_EMAILS`) get the role `admin`, and holders of the `users.manage`
permission change roles with `users.setRole`, see [Access Control](access.md#user-administration).

```typescript
export const CreateGroupWorkspacePermission = definePermission({
  id: 'workspaces.create-group',
  moduleId: CORE_MODULE_ID,
  type: 'global',
  default: 'user',
});
```

### Configuring Permissions

The `permissions` option of the server configuration grants a permission of any type to another role, by permission
id. For workspace and content permissions, it changes the default of all workspaces, which their settings can still
override. The server fails to start if an id is not a registered permission, or the role is not a role of its type
within `min` and `max`:

```typescript
createLyvelyServer({
  // Other options...
  config: {
    permissions: { 'workspaces.create-group': 'admin', 'content.write': 'author' },
  },
});
```

### `useGlobalPermissions` Composable

In the frontend you can make use of the `useGlobalPermissions` composable for reactive permission checks. For visitors,
it checks the global permissions granted to `visitor`, which the web app receives with `app.config`:

```html
<script lang="ts" setup>
  const { isAllowed } = useGlobalPermissions(PermissionA, PermissionB);
</script>
```

The `isAllowed` result ensures **any** given permission was granted, while the `isAllowedStrict` result ensures that
**all** provided permissions are granted.

## Workspace Permissions

Workspace permissions manage access to certain workspace features. Workspace permissions support the following user
roles:

| Role             | Description                                          |
| ---------------- | ---------------------------------------------------- |
| **Owner**        | Owner of the workspace.                              |
| **Admin**        | Admin of the workspace.                              |
| **Moderator**    | Moderator of the workspace.                          |
| **Member**       | Simple member of the workspace.                      |
| **Guest**        | Guest member of the workspace.                       |
| **Organization** | Organization member of the workspace's organization. |
| **Follower**     | Follower of the workspace.                           |
| **User**         | An authenticated user.                               |
| **Visitor**      | An unauthenticated visitor.                          |

Only the roles from `owner` to `guest` can be assigned through a membership. The others describe users without a
membership.

### `useWorkspacePermissions` Composable

Within your views or stores you can use the `useWorkspacePermissions` composable to check for permissions of the
current user in the active workspace:

```typescript
const { isAllowed, isAllowedStrict } = useWorkspacePermissions(VotePollPermission);
```

## Content Permissions

Content permissions manage user access to certain content features. Content permissions support the following user
roles:

| Role             | Description                                          |
| ---------------- | ---------------------------------------------------- |
| **Owner**        | Owner of the workspace.                              |
| **Admin**        | Admin of the workspace.                              |
| **Manager**      | Manager of the content.                              |
| **Author**       | Author of the content.                               |
| **Assignee**     | Assignee of the content.                             |
| **Moderator**    | Moderator of the workspace.                          |
| **Member**       | Simple member of the workspace.                      |
| **Guest**        | Guest member of the workspace.                       |
| **Organization** | Organization member of the workspace's organization. |
| **Follower**     | Follower of the workspace.                           |
| **User**         | An authenticated user.                               |
| **Visitor**      | An unauthenticated visitor.                          |

The content role of a user is their workspace role, unless they have a role on the content itself that ranks higher.
While they are a member of the workspace, its managers have the role `manager`, its author `author` and its assignees
`assignee`. These rank above moderators on that content, but not above admins and owners.

Holders of the `content.assign` permission make members managers or assignees with `content.assign` and remove them with
`content.unassign`. The content model lists them in `meta.managerIds` and `meta.assigneeIds`:

```typescript
await client.core.content.assign({ wid, cid, uid, role: 'assignee' });
```

### Core Content Permissions

The core module defines the following content permissions:

| Permission       | Description                                    | Default     |
| ---------------- | ---------------------------------------------- | ----------- |
| `content.write`  | Edit content.                                  | `moderator` |
| `content.delete` | Delete content.                                | `moderator` |
| `content.assign` | Make members managers or assignees of content. | `moderator` |
| `content.manage` | Change the permissions of one content.         | `manager`   |

`content.write`, `content.delete` and `content.assign` can be granted to roles from `manager` to `member`. For example, granting `content.write` to `author` lets only
authors edit their content, besides managers, admins and owners, while granting it to `member` lets every member edit
all content.

`contentProcedure` and the procedures generated by `contentCrud` check them through the `content.write` and
`content.delete` [policies](policies.md), whose default checks are these permissions. A project can replace the
policies with `overridePolicy`. Reading content is not a permission: it requires a workspace role at least as
privileged as the visibility of the content.

### Content Overrides

Holders of the `content.manage` permission grant a content permission to another role for one content only, with
`content.setPermission`. These overrides take precedence over the workspace settings, are listed in
`meta.permissions` of the content model, and `null` removes one:

```typescript
await client.core.content.setPermission({ wid, cid, permission: 'content.write', role: 'member' });
```

### `hasContentPermission`

In the frontend, `hasContentPermission` checks a content permission of the current user on a content of the active
workspace, including its managers, assignees and overrides, and `canWriteContent` checks `content.write`:

```typescript
const editable = computed(() => hasContentPermission(props.content, ContentWritePermission));
```

## Permission Settings

Users with the `workspaces.settings.manage` permission, by default admins, can grant workspace and content permissions
to another role in the workspace settings. The role must be a role of the permission's type within `min` and `max` of
the permission, and is stored in the settings of the workspace.

In an archived workspace, all workspace and content permissions except `workspaces.settings.manage` are denied.

## Member Groups

Besides a role, workspace and content permissions can be granted to member groups. A user has such a permission if
their role is privileged enough, or if they belong to one of the groups it is granted to. Groups only grant: they
never take a permission away from a role. They also don't widen a permission past its `max`: a group grant only
reaches members whose role could be granted the permission, so `workspaces.settings.manage` granted to a group reaches
its admins only, and nothing reaches guests unless `max` allows guests.

Groups belong to one workspace, and only its members can join them. Members leave its groups when they leave the
workspace. Putting someone into a group grants them the group's permissions, so holders of
`workspaces.settings.manage`, who also grant permissions to groups, manage them with the following procedures:

| Procedure                                         | Description                                             |
| ------------------------------------------------- | ------------------------------------------------------- |
| `groups.list`                                     | Lists the groups of a workspace with their members.     |
| `groups.create`, `groups.update`, `groups.delete` | Manages the groups of a workspace; `uids` sets members. |

`workspaces.setPermissionGroups` grants a workspace or content permission to groups in the workspace settings, and
`content.setPermissionGroups` grants a content permission to groups for one content, replacing the groups of the
workspace for it:

```typescript
await client.core.workspaces.setPermissionGroups({
  wid,
  permission: 'tags.manage',
  groupIds: [editorsId],
});
```

The workspace model contains the ids of the user's groups (`groupIds`) and the groups of each content permission
(`contentPermissionGroups`), so `useWorkspacePermissions` and `hasContentPermission` include groups as well. Global
permissions are not granted to groups.

Deleting a group takes it out of all grants. A module that stores group ids itself removes them on
`tableEvent(memberGroups, 'deleted')`, see [Events](./modules.md#events).
