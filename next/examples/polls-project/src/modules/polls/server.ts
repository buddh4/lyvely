import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  content,
  contentCrud,
  contentProcedure,
  defineModule,
  findMigrations,
  requirePermission,
  tableEvent,
  unwrapOrThrow,
} from '@lyvely/core/server';
import { roleOfLevel } from '@lyvely/core/shared';
import {
  POLLS_MODULE_ID,
  PollType,
  PollsFeature,
  VotePollPermission,
  type PollOption,
  type PollVotedEvent,
} from './shared';
import { castVote, countVotes, deleteVotes, findVote } from './polls.service';

const pollsConfig = z.object({
  /** Whether users may change their vote. */
  allowRevote: z.boolean().default(true),
});

export const pollsModule = defineModule({
  id: POLLS_MODULE_ID,
  contentTypes: [PollType],
  permissions: [VotePollPermission],
  features: [PollsFeature],
  config: pollsConfig,
  migrations: findMigrations(import.meta.url),

  router: {
    ...contentCrud(PollType),

    vote: contentProcedure(PollType, 'read', { optionId: z.string() })
      .use(requirePermission(VotePollPermission))
      .handler(async ({ context, input }) => {
        const { options } = context.content.config as { options: PollOption[] };
        if (!options.some((option) => option.id === input.optionId)) {
          throw new ORPCError('BAD_REQUEST', { message: 'Unknown option' });
        }

        const { allowRevote } = context.platform.moduleConfig({
          id: POLLS_MODULE_ID,
          config: pollsConfig,
        });
        const vote = { cid: context.content.id, uid: context.user.id, optionId: input.optionId };
        unwrapOrThrow(await castVote(context.db, vote, allowRevote), {
          already_voted: { code: 'CONFLICT', message: 'Already voted' },
        });

        const counts = await countVotes(context.db, context.content.id);
        context.platform.live.publishWorkspaceEvent<PollVotedEvent>({
          kind: 'polls.voted',
          wid: context.workspace.id,
          cid: context.content.id,
          visibility: roleOfLevel(context.content.visibility),
          counts,
        });
        return { counts, myVote: input.optionId };
      }),

    results: contentProcedure(PollType, 'read', {}).handler(async ({ context }) => ({
      counts: await countVotes(context.db, context.content.id),
      myVote: await findVote(context.db, context.content.id, context.user.id),
    })),
  },

  setup(platform) {
    // Content is soft-deleted, so the foreign key cascade doesn't fire; clean up through the event instead.
    platform.events.on(tableEvent(content, 'deleted'), async ({ db, row }) => {
      if (row.type === PollType.type) {
        await deleteVotes(db, row.id);
      }
    });
  },
});
