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

Registration, email verification, login, logout and password reset require HTTP. These operations set or
clear the session cookie or can close the calling WebSocket before it receives a response.
With `auth.verifyEmail`, enabled by default except in development, new users confirm their email with a mailed
code before they can sign in.

A successful sign-in replaces the session in the browser's cookie, even when switching accounts. Each user
can have up to 20 active sessions. A new sign-in keeps the 19 newest unexpired sessions after replacing the
browser's previous session. Failed attempts and registration pending email verification leave the cookie unchanged.

The cookie contains a random 32-byte token. PostgreSQL stores its
SHA-256 hash and a fixed expiration, 30 days by default (`auth.sessionTtlSeconds`). Each authenticated RPC
loads the active session and its user together. Expired sessions are rejected immediately and removed on
startup and hourly.

`auth.logout` revokes the current session. Resetting the password or disabling the account revokes all its
sessions. The server closes affected local WebSockets and HTTP event streams after the transaction commits.
Other servers receive PostgreSQL deletion notifications. Each server also rechecks connected sessions
every minute and on listener reconnect.

Before accepting a WebSocket upgrade, the server looks up the cookie and registers any active session for
revocation. All live streams on that socket share the registration. Each RPC still checks the cookie against
the database so changes to the account or its role take effect on the next call. HTTP event streams register
independently. Visitors can open a WebSocket and use public procedures.

Procedures based on `publicProcedure` can be called by anyone, with `context.user` set to `null` for visitors.
`authedProcedure` requires a signed-in user and fails with `UNAUTHORIZED` otherwise.

Each user has a global role, `user` by default, which decides their [global permissions](permissions.md#global-permissions).

### User Administration

The users listed in the `admins` configuration (env: `LYVELY_ADMIN_EMAILS`, comma-separated) get the global role
`admin` when they sign up and whenever the server starts. This is how the first admin is created.

Holders of the global `users.manage` permission, by default admins, administer users with the following procedures:

| Procedure           | Description                                                                           |
| ------------------- | ------------------------------------------------------------------------------------- |
| `users.list`        | Lists users by registration date, optionally filtered by part of their email or name. |
| `users.setRole`     | Changes the global role of another user.                                              |
| `users.setDisabled` | Disables or re-enables the account of another user.                                   |

Nobody changes their own account this way, or a user with a more privileged role than their own. Disabled users can't
sign in. Re-enabling an account requires a fresh sign-in.

### Signed Tokens

`platform.tokens` signs short-lived tokens for one purpose, e.g. a link in a mail that confirms an action. They are
signed with a key derived from `auth.jwtSecret`. Session cookies use a separate opaque token format.

```typescript
const token = await context.platform.tokens.sign('polls.close', { subject: poll.id }, 60 * 60);

// Later, e.g. in a procedure that receives the token from the link:
const payload = await context.platform.tokens.verify('polls.close', input.token);
if (!payload) throw new ORPCError('BAD_REQUEST', { message: 'Invalid or expired link' });
```

Tokens are stateless and stay valid until they expire, so use short lifetimes. Prefix purposes with the module id.

## Workspace Access

`requireWorkspace` loads the workspace given by the mapped input and resolves the role of the user in it:

- Members have the role of their membership, from `owner` to `guest`.
- Members of the organization the workspace belongs to have the role `organization`.
- Followers of the workspace have the role `follower`.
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

### Organizations and Follows

An organization is a workspace of the type `organization`, which other workspaces can belong to. Its members get the
role `organization` in each of these workspaces, so workspaces and content with the visibility `organization` are
visible to them. They don't get further rights there.

A workspace's organization is chosen when it is created and never changes afterwards, so the `oid` of its rows stays
valid. There is no procedure to add a workspace to an organization or to take it out.

| Procedure                  | Description                                                                                                                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspaces.create`        | With `type: 'organization'`, creates an organization. Needs the global `workspaces.create-organization` permission. With `oid`, creates a workspace in that organization. Needs `organizations.create-workspace` there. |
| `organizations.workspaces` | Lists the workspaces of an organization that the user can see.                                                                                                                                                          |
| `workspaces.follow`        | Follows a visible workspace, which gives the role `follower` there. Needs the `workspaces.follow` permission.                                                                                                           |
| `workspaces.unfollow`      | Stops following a workspace.                                                                                                                                                                                            |
| `workspaces.followers`     | Lists the followers of a workspace, for those who may manage its members.                                                                                                                                               |

A workspace belongs to at most one organization, whose id the workspace model contains as `organizationId`.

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

| Property     | Description                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| `isPublic`   | The route can be opened without signing in.                                                             |
| `role`       | The minimum role in the workspace; users with a less privileged role are redirected to an error page.   |
| `permission` | A workspace permission the user needs; users without it are redirected to an error page.                |
| `feature`    | The workspace feature; if it is disabled, the user is redirected to the default route of the workspace. |

```typescript
export const pollsRoutes = [
  {
    name: 'PollsSettings',
    path: workspacePath('/polls/settings'),
    meta: { permission: PollsManagePermission.id, feature: PollsFeature.id },
    component: () => import('./components/PollsSettings.vue'),
  },
];
```

Prefer `permission` over `role`, so workspaces can grant the page to other roles or to member groups. The active
workspace is synced live: when the user's role, member groups or the workspace's settings change, the open page is
checked again, and users who no longer meet its requirements are redirected as if they had opened it. Users who lose
access to the workspace itself are sent to its error page.

Within views and stores, use `useWorkspacePermissions`, `useGlobalPermissions`, `hasContentPermission` and
`useWorkspaceFeatures` for reactive checks.
