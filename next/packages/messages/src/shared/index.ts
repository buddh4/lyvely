import { z } from 'zod';
import { defineContentType, definePermission, type ModelOf } from '@lyvely/core/shared';

export const MESSAGES_MODULE_ID = 'messages';

export const CreateMessagePermission = definePermission({
  id: 'messages.create',
  moduleId: MESSAGES_MODULE_ID,
  type: 'workspace',
  default: 'member',
  min: 'admin',
  max: 'user',
});

const messageText = z.string().trim().min(1).max(10_000);

export const MessageType = defineContentType({
  type: 'message',
  config: z.object({}),
  state: z.object({}),
  create: z.object({ text: messageText }),
  update: z.object({ text: messageText }),
  permissions: { create: CreateMessagePermission },
  build: (input) => ({ text: input.text, config: {}, state: {} }),
  applyUpdate: (_current, input) => ({ text: input.text }),
});

export type MessageModel = ModelOf<typeof MessageType>;
