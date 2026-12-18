import type { z } from 'zod';

/** What form components need from a validator. Replaces v1's class-validator based `ModelValidator`. */
export interface IFormValidator<T extends object = any> {
  getLabelKey(): string | null;
  setLabelKey(labelKey: string): void;
  getPropertyLabel(property: keyof T): string | null;
  setPropertyLabel(property: keyof T, label: string): void;
  getError(property: keyof T): string | undefined;
  getErrorSummary(): string[];
  validate(): Promise<boolean>;
  validateField(property: keyof T): Promise<boolean>;
}

export interface ValidationIssue {
  path: PropertyKey[];
  message: string;
  /** Zod's issue code and limits, for translating the issue. */
  code?: string;
  minimum?: unknown;
  maximum?: unknown;
}

export interface ZodFormValidatorOptions<T> {
  labelKey?: string;
  propertyLabels?: Partial<Record<keyof T, string>>;
  /** Turns an issue into a user-facing message, e.g. through i18n. Defaults to Zod's message. */
  translate?: (issue: ValidationIssue, property: keyof T & string) => string | undefined;
}

/**
 * Validates a form model against the same Zod schema the procedure uses for its input.
 * Wrap instances in `reactive()` or `ref()` so templates update when errors change.
 */
export class ZodFormValidator<T extends object> implements IFormValidator<T> {
  private errors: Partial<Record<keyof T, string>> = {};
  private labelKey: string | null;
  private readonly propertyLabels: Partial<Record<keyof T, string>>;
  // A closure, since `reactive()` would wrap a schema stored on the instance, and Zod can't run behind a proxy.
  private readonly parse: (model: T) => ReturnType<z.ZodType<any>['safeParseAsync']>;

  constructor(
    schema: z.ZodType<any>,
    private model: T,
    private readonly options: ZodFormValidatorOptions<T> = {}
  ) {
    this.parse = (model) => schema.safeParseAsync(model);
    this.labelKey = options.labelKey ?? null;
    this.propertyLabels = { ...options.propertyLabels };
  }

  setModel(model: T) {
    this.model = model;
    this.reset();
  }

  getLabelKey() {
    return this.labelKey;
  }

  setLabelKey(labelKey: string) {
    this.labelKey = labelKey;
  }

  getPropertyLabel(property: keyof T) {
    return this.propertyLabels[property] ?? null;
  }

  setPropertyLabel(property: keyof T, label: string) {
    this.propertyLabels[property] = label;
  }

  getError(property: keyof T) {
    return this.errors[property];
  }

  getErrorSummary() {
    return Object.values(this.errors).filter((error): error is string => !!error);
  }

  hasErrors() {
    return this.getErrorSummary().length > 0;
  }

  reset() {
    this.errors = {};
  }

  setError(property: keyof T, message: string) {
    this.errors[property] = message;
  }

  /** Shows issues returned by the server, e.g. the `issues` of an oRPC `BAD_REQUEST`. */
  setIssues(issues: readonly ValidationIssue[]) {
    for (const issue of issues) this.applyIssue(issue);
  }

  /** Shows the field errors of a failed request; `loadingStatus` calls this. */
  setErrors(fields: readonly { property: string; errors?: string[] }[]) {
    this.setIssues(
      fields.map(({ property, errors }) => ({ path: [property], message: errors?.[0] ?? '' }))
    );
  }

  async validate() {
    this.reset();
    const result = await this.parse(this.model);
    if (!result.success) this.setIssues(result.error.issues);
    return result.success;
  }

  async validateField(property: keyof T) {
    delete this.errors[property];
    const result = await this.parse(this.model);
    const issue = result.success
      ? undefined
      : result.error.issues.find((i) => i.path[0] === property);
    if (issue) this.applyIssue(issue);
    return !issue;
  }

  private applyIssue(issue: ValidationIssue) {
    const property = issue.path[0] as keyof T & string;
    if (property === undefined || this.errors[property]) return;
    this.errors[property] = this.options.translate?.(issue, property) ?? issue.message;
  }
}
