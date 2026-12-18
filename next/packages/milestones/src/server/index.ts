import { z } from 'zod';
import {
  authedProcedure,
  contentCrud,
  defineModule,
  findMigrations,
  publicProcedure,
  requireContent,
  requireFeature,
  requireWorkspace,
  unwrapOrThrow,
} from '@lyvely/core/server';
import { roleOfLevel, zDate, zId } from '@lyvely/core/shared';
import { calendarPlanProcedures } from '@lyvely/calendar-plan/server';
import {
  MILESTONES_MODULE_ID,
  MilestonesFeature,
  MilestoneType,
  type MilestoneRelation,
  type MilestoneRelationChangedEvent,
} from '../shared';
import { getMilestoneProgress } from './milestone-progress';
import { findMilestoneOf, listRelatedContent, setMilestone } from './milestones.service';

export * from './milestone-progress';
export * from './milestones.tables';
export * from './milestones.service';

const contentRef = z.object({ wid: zId, cid: zId });

export const milestonesModule = defineModule({
  id: MILESTONES_MODULE_ID,
  contentTypes: [MilestoneType],
  migrations: findMigrations(import.meta.url),
  router: {
    ...contentCrud(MilestoneType),
    ...calendarPlanProcedures(MilestoneType),

    /** Assigns content of any type to a milestone, or removes it with `mid: null`. */
    setMilestone: authedProcedure
      .input(contentRef.extend({ mid: zId.nullable() }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(MilestonesFeature))
      .use(requireContent('write'), (input) => input.cid)
      .handler(async ({ context, input }) => {
        const { workspace, role, content } = context;
        unwrapOrThrow(
          await setMilestone(context.db, context.platform, {
            wid: workspace.id,
            oid: workspace.oid,
            role,
            content,
            mid: input.mid,
          }),
          {
            milestone_not_found: { code: 'NOT_FOUND', message: 'Milestone not found' },
            not_relatable: {
              code: 'BAD_REQUEST',
              message: 'Milestones can not belong to a milestone',
            },
          }
        );
        context.platform.live.publishWorkspaceEvent<MilestoneRelationChangedEvent>({
          kind: 'milestones.relationChanged',
          wid: workspace.id,
          visibility: roleOfLevel(content.visibility),
          cid: content.id,
          mid: input.mid,
        });
        return { mid: input.mid };
      }),

    /** The milestone content belongs to. */
    milestoneOf: publicProcedure
      .input(contentRef)
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(MilestonesFeature))
      .use(requireContent('read'), (input) => input.cid)
      .handler(async ({ context }) => ({
        mid: await findMilestoneOf(context.db, context.content.id),
      })),

    /** Content related to milestones, optionally only to `mids`, with its progress on `date`. */
    relations: publicProcedure
      .input(z.object({ wid: zId, mids: z.array(zId).max(500).optional(), date: zDate }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(MilestonesFeature))
      .handler(async ({ context, input }): Promise<MilestoneRelation[]> => {
        const { db, platform, user, workspace, role } = context;
        const related = await listRelatedContent(db, { wid: workspace.id, role, mids: input.mids });
        const progress = await getMilestoneProgress(
          related.map(({ content }) => content),
          { db, platform, user, wid: workspace.id, role, date: input.date }
        );
        return related.map(({ mid, content }) => ({
          mid,
          cid: content.id,
          type: content.type,
          title: content.title,
          text: content.text,
          progress: progress.get(content.id),
        }));
      }),
  },
});
