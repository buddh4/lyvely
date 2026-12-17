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

| Type        | Role of the user                                                    | Configured by                          |
|-------------|---------------------------------------------------------------------|----------------------------------------|
| `global`    | Their global role, or `visitor` if they are not signed in.          | `globalPermissions` of the server config |
| `workspace` | Their role in the workspace.                                        | The settings of the workspace          |
| `content`   | Their role on the content, see [Content Permissions](#content-permissions). | The settings of the workspace |

A permission is granted to a role and to all roles with more privileges. If no role is configured for a permission,
the permission system falls back to the default role of the permission definition.

Permissions are checked on the server. The web app receives the global permissions of the signed-in user, the workspace
permissions of the user in the active workspace and the roles of the content permissions, so it can hide actions the
user is not allowed to perform without asking the server.

## Permission Definition

Permissions are defined in the `shared` part of a module with `definePermission` from `@lyvely/core/shared`, which
supports the following properties:

| Field         | Description                                                                                    |
|---------------|------------------------------------------------------------------------------------------------|
| `id`          | A unique permission ID, prefixed with the module ID.                                           |
| `moduleId`    | The ID of the module exporting the permission.                                                 |
| `type`        | The type of permission: `global`, `workspace` or `content`.                                    |
| `name`        | An optional translatable permission name used in the permission settings.                     |
| `description` | An optional translatable permission description used in the permission settings.              |
| `default`     | The default role assigned to this permission, subject to configuration overrides.             |
| `min`         | Roles at least this privileged always keep the permission. (default: the most privileged role) |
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

## Global Permissions

Global permissions encompass platform-wide user permissions and are associated with the following roles:

| Role          | Description                          |
|---------------|--------------------------------------|
| **Admin**     | Global platform admin.               |
| **Moderator** | Global platform moderator.           |
| **User**      | Any "normal" authenticated user.     |
| **Visitor**   | Non-authenticated platform visitor.  |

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

### Configuring Global Permissions

The `globalPermissions` option of the server configuration grants a global permission to another role, by permission
id. The server fails to start if an id is not a registered global permission, or the role is outside of `min` and
`max`:

```typescript
createLyvelyServer({
  // Other options...
  config: {
    globalPermissions: { 'workspaces.create-group': 'admin' },
  },
});
```

### `useGlobalPermissions` Composable

In the frontend you can make use of the `useGlobalPermissions` composable for reactive permission checks. Visitors have
no global permissions in the web app:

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

| Role             | Description                                             |
|------------------|---------------------------------------------------------|
| **Owner**        | Owner of the workspace.                                 |
| **Admin**        | Admin of the workspace.                                 |
| **Moderator**    | Moderator of the workspace.                             |
| **Member**       | Simple member of the workspace.                         |
| **Guest**        | Guest member of the workspace.                          |
| **Organization** | Organization member of the workspace's organization.    |
| **Follower**     | Follower of the workspace.                              |
| **User**         | An authenticated user.                                  |
| **Visitor**      | An unauthenticated visitor.                             |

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

| Role             | Description                                             |
|------------------|---------------------------------------------------------|
| **Owner**        | Owner of the workspace.                                 |
| **Admin**        | Admin of the workspace.                                 |
| **Manager**      | Manager of the content.                                 |
| **Author**       | Author of the content.                                  |
| **Assignee**     | Assignee of the content.                                |
| **Moderator**    | Moderator of the workspace.                             |
| **Member**       | Simple member of the workspace.                         |
| **Guest**        | Guest member of the workspace.                          |
| **Organization** | Organization member of the workspace's organization.    |
| **Follower**     | Follower of the workspace.                              |
| **User**         | An authenticated user.                                  |
| **Visitor**      | An unauthenticated visitor.                             |

The content role of a user is their workspace role, unless they have a role on the content itself that ranks higher.
The author of a content has the role `author` on it while they are a member of the workspace, so authors rank above
moderators on their own content, but not above admins and owners.

:::warning
The **Manager** and **Assignee** roles can already be configured, but are not yet assigned to any user.
:::

### Core Content Permissions

The core module defines the following content permissions:

| Permission       | Description          | Default     |
|------------------|----------------------|-------------|
| `content.write`  | Edit content.        | `moderator` |
| `content.delete` | Delete content.      | `moderator` |

Both can be granted to roles from `manager` to `member`. For example, granting `content.write` to `author` lets only
authors edit their content, besides managers, admins and owners, while granting it to `member` lets every member edit
all content.

`contentProcedure` and the procedures generated by `contentCrud` check them through the `content.write` and
`content.delete` [policies](policies.md), whose default checks are these permissions. A project can replace the
policies with `overridePolicy`. Reading content is not a permission: it requires a workspace role at least as
privileged as the visibility of the content.

### `hasContentPermission`

In the frontend, `hasContentPermission` checks a content permission of the current user on a content of the active
workspace, and `canWriteContent` checks `content.write`:

```typescript
const editable = computed(() => hasContentPermission(props.content, ContentWritePermission));
```

## Permission Settings

Users with the `workspaces.settings.manage` permission, by default admins, can grant workspace and content permissions
to another role in the workspace settings. The role must be a role of the permission's type within `min` and `max` of
the permission, and is stored in the settings of the workspace.

In an archived workspace, all workspace and content permissions except `workspaces.settings.manage` are denied.
