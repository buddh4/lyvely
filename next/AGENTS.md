# Agent guidelines for Lyvely v2

Conventions for code in this workspace. Ported v1 packages (`packages/web`, `packages/ui`, `packages/legacy-*`) keep
v1's style until they are reworked; new v2 code follows these rules.

## Code style

- Use `@module/...` imports for code from other modules whenever the alias is available. Use relative imports
  for files within the same module.

- Always use braces for loops and conditional blocks. A brace-less single line is only allowed for early exits that
  stay on one line (within `printWidth: 100`): `if (!valid) return null;`, `if (!user) throw new ORPCError('UNAUTHORIZED');`,
  `continue` and `break`. If an early exit wraps onto multiple lines, use braces (enforced by ESLint `curly: ['error', 'multi-line']`).

  ```ts
  // Good
  if (!module.migrations) return;
  for (const module of modules) {
    await module.setup?.(platform);
  }

  // Bad
  for (const module of modules) await module.setup?.(platform);
  if (result.success) this.configs.set(id, result.data);
  else errors.push(message);
  ```

## Server

- Routers (`*.router.ts`, a module's `router`) handle input, access checks and the response shape. They never import
  tables or `drizzle-orm`; queries live in `*.service.ts` functions that take `db` as their first argument.
- A service that can fail for expected reasons returns `Result<T, Reason>` via `ok(value)` / `fail('reason')`, never
  `null` or `boolean`. Routers map every reason with `unwrapOrThrow(result, { reason: { code, message } })`, which
  passes it to clients as `error.data.reason`. Plain lookups may return `undefined`; unexpected errors throw.

## Naming

- v1 "profiles" are **workspaces** in v2 (`workspaces` table, `wid`, `WorkspaceRole`, `rpc.workspaces.*`). `packages/web` uses workspace;
  only `legacy-interface` and names imported from it keep v1's "profile", and `pid` is not renamed yet.
