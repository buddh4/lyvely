export type PolicyCheck<TContext> = (context: TContext) => boolean | Promise<boolean>;

/** A named access rule. Projects can replace it with `overridePolicy` without touching the module defining it. */
export interface Policy<TContext> {
  id: string;
  check: PolicyCheck<TContext>;
}

export interface PolicyOverride {
  id: string;
  check: PolicyCheck<any>;
}

export function definePolicy<TContext>(id: string, check: PolicyCheck<TContext>): Policy<TContext> {
  return { id, check };
}

export function overridePolicy<TContext>(
  policy: Policy<TContext>,
  check: PolicyCheck<TContext>
): PolicyOverride {
  return { id: policy.id, check };
}
