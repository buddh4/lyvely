import { expect, it, vi } from 'vitest';
import { defineFeature } from '@lyvely/core/shared';
import { StreamEntryLayout } from '../interfaces';
import {
  getContentFormModels,
  getContentTypeOptions,
  getStreamEntryLayout,
  registerContentType,
} from './content-stream-entry.registry';

vi.mock('@lyvely/ui', () => ({ resolveComponentRegistration: (component: unknown) => component }));
vi.mock('../../core', () => ({ getModule: () => undefined }));

const feature = defineFeature({
  id: 'notes',
  moduleId: 'notes',
  type: 'workspace',
  enabledByDefault: true,
});
const createModel = () => ({ text: '' });
const editModel = () => ({ text: 'edit' });

it('takes the type and feature from the definition', () => {
  registerContentType({ definition: { type: 'note', feature }, moduleId: 'notes', name: 'Note' });
  expect(getContentTypeOptions('note')).toMatchObject({
    type: 'note',
    feature: 'notes',
    moduleId: 'notes',
  });
});

it('finds registrations by the type content arrives with', () => {
  registerContentType({
    definition: { type: 'message' },
    moduleId: 'messages',
    name: 'Message',
    interfaces: { stream: { entryOptions: { layout: StreamEntryLayout.Message } } },
  });
  expect(getStreamEntryLayout({ type: 'message' } as any)).toBe(StreamEntryLayout.Message);
});

it('returns the form models of a type with an upsert modal', () => {
  registerContentType({
    definition: { type: 'task' },
    moduleId: 'tasks',
    name: 'Task',
    interfaces: { upsert: { createModel, editModel, component: {} as any } },
  });
  expect(getContentFormModels('task')).toMatchObject({ createModel, editModel });
});

it('has no form models without an upsert modal', () => {
  registerContentType({
    definition: { type: 'log' },
    moduleId: 'logs',
    name: 'Log',
    interfaces: { upsert: false },
  });
  expect(getContentFormModels('log')).toBeUndefined();
});
