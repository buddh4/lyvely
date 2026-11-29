# Access Control

In this section we'll explore Lyvely's methods for managing access to procedures and views. Access is decided on the
server in several layers, from the signed-in user to the workspace and the content:

1. **Authentication:** whether the user is signed in, see [Users and Sessions](#users-and-sessions).
2. **Workspace access:** the role of the user in the workspace and the workspace's visibility, see
   [Workspace Access](#workspace-access).
3. **Content access:** the visibility of the content and the content policies, see [Content Access](#content-access).
4. **Permissions, features and policies:** configurable rules for specific actions, see
   [Permissions](permissions.md), [Features](features.md) and [Policies](policies.md).

The web app hides what the user may not do, but the server decides on every call.

## Users and Sessions

Users sign in with their email and password. The server sets an `HttpOnly` session cookie containing a signed token,
which is valid for 30 days by default (`auth.sessionTtlSeconds`). With `auth.verifyEmail`, which is enabled by
default except in development, new users confirm their email with a mailed code before they can sign in.

Procedures based on `publicProcedure` can be called by anyone, with `context.user` set to `null` for visitors.
`authedProcedure` requires a signed-in user and fails with `UNAUTHORIZED` otherwise.

Each user has a global role, `user` by default, which decides their [global permissions](permissions.md#global-permissions).

## Workspace Access

`requireWorkspace` loads the workspace given by the mapped input and resolves the role of the user in it:

- Members have the role of their membership, from `owner` to `guest`.
- Other signed-in users have the role `user`.
- Visitors have the role `visitor`.

The workspace is only accessible if this role is at least as privileged as the visibility of the workspace. Otherwise,
the procedure fails with `NOT_FOUND`, so users without access cannot tell whether a workspace exists.

```typescript
const myProcedure = publicProcedure
  .input(z.object({ wid: zId }))
  .use(requireWorkspace(), (input) => input.wid)
  .handler(({ context }) => {
    // context.workspace and context.role are set
  });
```

`requireWorkspace` also accepts a minimum role, e.g. `requireWorkspace('member')`, and fails with `FORBIDDEN` for
less privileged roles. Prefer [permissions](permissions.md), so that workspaces can configure the access.

### Visitor Access

By default, visitors cannot access any workspace, even if its visibility is `visitor`. The `visitors` configuration of
the server allows visitors to open workspaces whose visibility is `visitor`, either all of them or only the ones with
the given handles:

```typescript
config: {
  visitors: { enabled: true, handles: ['public-team'] },
}
```

## Content Access

Content has a visibility as well, `member` by default. Users can only read content whose visibility is at most as
privileged as their role in the workspace, and lists of content leave out the rest. `requireContent` and
`contentProcedure` fail with `NOT_FOUND` for content the user cannot see.

Changing and deleting content is decided by the `ContentWritePolicy` and `ContentDeletePolicy`, whose default checks
are the `content.write` and `content.delete` [content permissions](permissions.md#content-permissions).

## Web Access

The web app checks the following properties of the `meta` of a route before it opens it:

| Property   | Description                                                                                             |
|------------|---------------------------------------------------------------------------------------------------------|
| `isPublic` | The route can be opened without signing in.                                                             |
| `role`     | The minimum role in the workspace; users with a less privileged role are redirected to an error page.  |
| `feature`  | The workspace feature; if it is disabled, the user is redirected to the default route of the workspace. |

```typescript
export const pollsRoutes = [{
  name: 'PollsSettings',
  path: workspacePath('/polls/settings'),
  meta: { role: 'admin', feature: PollsFeature.id },
  component: () => import('./components/PollsSettings.vue'),
}];
```

Within views and stores, use `useWorkspacePermissions`, `useGlobalPermissions`, `hasContentPermission` and
`useWorkspaceFeatures` for reactive checks.
