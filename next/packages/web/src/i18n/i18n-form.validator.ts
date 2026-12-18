import { ZodFormValidator, type ValidationIssue, type ZodFormValidatorOptions } from '@lyvely/ui';
import type { z } from 'zod';
import { translate } from './i18n';

function validationKey({ code, message, minimum }: ValidationIssue) {
  if (code === 'custom') return message;
  if (code === 'too_small' && minimum === 1) return 'validation.isNotEmpty';
  if (code === 'too_big') return 'validation.maxLength';
  return 'validation.invalid';
}

/** A form validator for a zod schema, with messages from the `validation` translations. */
export function createI18nValidator<T extends object>(
  schema: z.ZodType<any>,
  model: T,
  options: Omit<ZodFormValidatorOptions<T>, 'translate'> = {}
) {
  const validator: ZodFormValidator<T> = new ZodFormValidator<T>(schema, model, {
    ...options,
    translate(issue, property) {
      const labelKey = validator.getLabelKey();
      const label =
        validator.getPropertyLabel(property) ?? (labelKey ? `${labelKey}.${property}` : property);
      return translate(validationKey(issue), {
        property: translate(label),
        c1: String(issue.maximum),
      });
    },
  });
  return validator;
}
