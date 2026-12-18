# Features

Lyvely offers a mechanism for defining and managing feature switches. Features are defined in the `shared` part of a
module and are used by both the server and the web app to determine if specific features are enabled or disabled,
either globally or on a per-workspace basis. Modules can define multiple features and sub-features, granting
fine-grained control over feature switches.

## Feature Definition

Features are defined with `defineFeature` from `@lyvely/core/shared`, which supports the following properties:

| Property             | Description                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **id**               | A unique identifier, prefixed with the module ID and main feature ID in the case of sub-features, e.g. `polls.anonymous`. |
| **moduleId**         | The ID of the module to which the feature belongs.                                                                        |
| **type**             | Either `global` or `workspace`.                                                                                           |
| **title**            | An optional translatable title used in the feature settings.                                                              |
| **description**      | An optional translatable description used in the feature settings.                                                        |
| **enabledByDefault** | Specifies whether this feature is enabled, unless it is configured otherwise.                                             |
| **installable**      | Whether workspaces can enable or disable this workspace feature. (default: `true`)                                        |
| **dependencies**     | An optional array of IDs of other features. A feature is only considered enabled if all its dependencies are enabled.     |

#### Example:

In the following example, we define a workspace feature switch for a "Polls" module, which is disabled by default, and
a sub-feature that depends on it:

```typescript title=src/modules/polls/shared.ts
import { defineFeature } from '@lyvely/core/shared';

export const PollsFeature = defineFeature({
  id: 'polls',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  title: 'polls.features.polls.title',
  description: 'polls.features.polls.description',
  enabledByDefault: false,
});

export const AnonymousPollsFeature = defineFeature({
  id: 'polls.anonymous',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  title: 'polls.features.anonymous.title',
  enabledByDefault: true,
  dependencies: [PollsFeature.id],
});
```

:::note
A workspace feature only shows up in the feature settings of a workspace if it is installable. Sub-features are shown
below the features they depend on.
:::

## Feature Registration

To make a feature functional, add it to the `features` option of your [server module](modules.md#server-module). The
feature of a content type is registered automatically with the content type:

```typescript title=src/modules/polls/server.ts
export const pollsModule = defineModule({
  id: POLLS_MODULE_ID,
  contentTypes: [PollType],
  features: [AnonymousPollsFeature],
  // Other options...
});
```

The web app does not register features. It receives the ids of the enabled features from the server, so the web module
only refers to features by their id. The server fails to start if two different features use
the same id.

## Feature Configuration

A global feature is enabled or disabled by the `features.global` configuration of the server, and otherwise by
`enabledByDefault`.

A workspace feature switch check consists of three stages:

1. First, the settings of the workspace are checked to determine if a feature is enabled or disabled, if the workspace
   may switch it.
2. If there are no workspace settings, the `features.workspaces` configuration of the server is checked, which can be
   used to overwrite the default settings of a feature.
3. If no configuration is present for a feature, `enabledByDefault` determines whether it is enabled.

A feature is only enabled if all of its dependencies are enabled as well, so disabling a feature also disables its
sub-features. Workspace features may depend on global features.

### Workspace Settings

Users with the `workspaces.settings.manage` permission, by default admins, can enable and disable installable features
in the workspace settings. A feature is installable if its definition does not set `installable: false`, unless the
configuration says otherwise.

### Server Configuration

The `features` configuration of the server can be used to change the default settings for features as:

- Disable features by default which are enabled by default
- Enable features which are disabled by default
- Make features installable in the workspace settings which are not installable by default
- Prevent workspaces from switching certain features

Each of the lists `enabled`, `disabled`, `installable` and `nonInstallable` contains feature ids. Workspace features
can be configured for all workspaces with `default`, and for each workspace type with `user` and `group`.

Disable the `tasks` feature by default. Workspace admins can still enable this feature manually:

```typescript
createLyvelyServer({
  // Other options...
  config: {
    features: {
      workspaces: {
        default: { disabled: ['tasks'] },
      },
    },
  },
});
```

Enable the `premium` feature for group workspaces only, and do not let workspaces switch it:

```typescript
config: {
  features: {
    workspaces: {
      default: { disabled: ['premium'], nonInstallable: ['premium'] },
      group: { enabled: ['premium'] },
    },
  },
}
```

A list of a workspace type replaces the same list of `default`, unless it contains `^`, which also includes the list of
`default`. A feature a workspace type lists as enabled or installable is no longer disabled or non-installable by
`default`, and vice versa:

```typescript
config: {
  features: {
    global: { enabled: ['beta'] },
    workspaces: {
      default: { nonInstallable: ['tasks'] },
      group: { nonInstallable: ['^', 'premium'] },
    },
  },
}
```

The server fails to start if the configuration contains an id that is not a feature of the right type.

## Feature Switch

Now that we have registered our feature, we can use it in both the frontend and backend to control access to UI
components and procedures.

### Feature Switches in the Backend

#### Feature Switches for Procedures

The procedures of a content type check its feature automatically: `contentCrud` and `contentProcedure` fail with
`FORBIDDEN` while the feature is disabled in the workspace. Other procedures can use `requireFeature`, which must run
after `requireWorkspace` for workspace features:

```typescript
import { z } from 'zod';
import { authedProcedure, requireFeature, requireWorkspace } from '@lyvely/core/server';
import { zId } from '@lyvely/core/shared';

const myProcedure = authedProcedure
  .input(z.object({ wid: zId }))
  .use(requireWorkspace(), (input) => input.wid)
  .use(requireFeature(PollsFeature))
  .handler(async ({ context }) => {
    // Some business logic
  });
```

#### Manual Feature Checks

You can also check a feature manually with the platform. Workspace features need the workspace, while global features
are checked without it:

```typescript
if (context.platform.isFeatureEnabled(AnonymousPollsFeature, context.workspace)) {
  // Do something...
}
```

### Feature Switches in the Frontend

#### `useWorkspaceFeatureStore()`

To check if a feature is enabled in the active workspace, you can use the `useWorkspaceFeatureStore()` function as
follows:

```typescript
const isFeatureEnabled = computed(() =>
  useWorkspaceFeatureStore().isFeatureEnabled(PollsFeature.id)
);
```

The `isFeaturesEnabled` function of the store accepts multiple feature ids and ensures that **all** of them are
enabled. Enabled global features are included as well.

#### `useWorkspaceFeatures()` and `useGlobalFeatures()`

The `useWorkspaceFeatures` composable accepts multiple feature ids and provides a more convenient way of accessing
reactive feature switches of the active workspace. Outside of workspaces, `useGlobalFeatures` checks global features
by the app config:

```typescript
const { isEnabled } = useWorkspaceFeatures(PollsFeature.id);
const { isEnabled: isBetaEnabled } = useGlobalFeatures(BetaFeature.id);
```

#### Feature Switch in Menus

Menu entries with a `feature` property are only shown while the feature is enabled, if the menu is rendered with
`useWorkspaceMenu`:

```typescript
import { registerMenuEntry } from '@lyvely/ui';

registerMenuEntry(MY_MENU, {
  id: 'my-menu-polls',
  feature: PollsFeature.id,
  // Other Options...
});
```

```typescript
const { enabledMenuEntries } = useWorkspaceMenu(MY_MENU);
```

:::tip
Please refer to the [Menus Guide](../ui/menus.md) for more information about menus.
:::

#### Feature Switch in Routes

You can restrict route access by defining the `meta.feature` property of a route. If the feature is disabled, the user
is redirected to the default route of the workspace:

```typescript
export const pollsRoutes = [
  {
    name: 'Polls',
    path: workspacePath('/polls'),
    meta: {
      feature: PollsFeature.id,
      // Other options...
    },
    // ...
  },
];
```

#### Feature Switch for Content Types

The feature of a content type is taken from its definition by `registerContentType`. Content of a type whose feature is
disabled cannot be created from the web app.
