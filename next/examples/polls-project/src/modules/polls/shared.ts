import { z } from 'zod';
import {
  defineContentType,
  defineFeature,
  definePermission,
  type ModelOf,
  type WorkspaceLiveEvent,
} from '@lyvely/core/shared';

export const POLLS_MODULE_ID = 'polls';

/** Off by default: workspaces opt in. */
export const PollsFeature = defineFeature({
  id: 'polls',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  enabledByDefault: false,
});

export const CreatePollPermission = definePermission({
  id: 'polls.create',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  default: 'member',
  min: 'admin',
  max: 'member',
});

export const VotePollPermission = definePermission({
  id: 'polls.vote',
  moduleId: POLLS_MODULE_ID,
  type: 'workspace',
  default: 'member',
  min: 'moderator',
  max: 'user',
});

export interface PollOption {
  id: string;
  label: string;
}

const question = z.string().trim().min(3).max(300);

export const PollType = defineContentType({
  type: 'poll',
  config: z.object({ options: z.array(z.object({ id: z.string(), label: z.string() })) }),
  state: z.object({}),
  create: z.object({
    question,
    options: z.array(z.string().trim().min(1).max(100)).min(2).max(10),
  }),
  update: z.object({ question }),
  permissions: { create: CreatePollPermission },
  feature: PollsFeature,
  build: (input) => ({
    title: input.question,
    config: {
      options: input.options.map((label, index): PollOption => ({ id: `o${index + 1}`, label })),
    },
    state: {},
  }),
  applyUpdate: (_current, input) => ({ title: input.question }),
});

export type PollModel = ModelOf<typeof PollType>;

/** Vote counts by option id. */
export type PollCounts = Record<string, number>;

/** Published to the workspace when someone votes, so open polls update live. */
export interface PollVotedEvent extends WorkspaceLiveEvent {
  kind: 'polls.voted';
  cid: string;
  counts: PollCounts;
}
