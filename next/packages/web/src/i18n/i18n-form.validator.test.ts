import { reactive } from 'vue';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createI18nValidator } from './i18n-form.validator';

vi.mock('./i18n', () => ({
  translate: (key: string, params?: Record<string, string>) =>
    params ? `${key}:${params.property}:${params.c1}` : key,
}));
vi.mock('@lyvely/ui', () => import('../../../ui/src/validation/form-validator'));

const schema = z.object({ text: z.string().trim().min(1).max(5) });

it('translates a missing value', async () => {
  const validator = createI18nValidator(schema, { text: ' ' });
  validator.setLabelKey('messages.fields');
  expect(await validator.validate()).toBe(false);
  expect(validator.getError('text')).toBe('validation.isNotEmpty:messages.fields.text:undefined');
});

it('translates a too long value with its limit', async () => {
  const validator = createI18nValidator(schema, { text: 'too long' });
  expect(await validator.validate()).toBe(false);
  expect(validator.getError('text')).toBe('validation.maxLength:text:5');
});

it('accepts a valid model', async () => {
  const validator = createI18nValidator(schema, { text: 'ok' });
  expect(await validator.validate()).toBe(true);
  expect(validator.getErrorSummary()).toEqual([]);
});

it('shows field errors of a failed request', () => {
  const validator = createI18nValidator(schema, { text: 'ok' });
  validator.setErrors([{ property: 'text', errors: ['unique'] }]);
  expect(validator.getError('text')).toBe('validation.invalid:text:undefined');
});

it('validates behind a reactive proxy', async () => {
  const validator = reactive(createI18nValidator(schema, { text: 'ok' }));
  expect(await validator.validate()).toBe(true);
});
