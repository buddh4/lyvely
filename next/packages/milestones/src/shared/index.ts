import { z } from 'zod';
import { CalendarInterval } from '@lyvely/dates';
import { defineContentType, defineFeature, definePermission, type ModelOf } from '@lyvely/core/shared';
import { CalendarIntervalInput, type CalendarPlanConfig } from '@lyvely/calendar-plan/shared';

export const MILESTONES_MODULE_ID = 'milestones';

export const MilestonesFeature = defineFeature({
  id: 'milestones',
  moduleId: MILESTONES_MODULE_ID,
  title: 'milestones.features.milestones.name',
  description: 'milestones.features.milestones.description',
  enabledByDefault: true,
});

export const CreateMilestonePermission = definePermission({
  id: 'milestones.create',
  moduleId: MILESTONES_MODULE_ID,
  name: 'milestones.permissions.milestone.create.name',
  default: 'member',
  min: 'admin',
  max: 'member',
});

const title = z.string().trim().min(1).max(250);
const text = z.string().trim().max(2000).optional();

export const MilestoneType = defineContentType({
  type: 'milestone',
  config: z.object({ interval: CalendarIntervalInput }) as z.ZodType<CalendarPlanConfig>,
  state: z.object({}),
  create: z.object({ title, text, interval: CalendarIntervalInput.default(CalendarInterval.Unscheduled) }),
  update: z.object({ title, text, interval: CalendarIntervalInput }),
  permissions: { create: CreateMilestonePermission },
  feature: MilestonesFeature,
  build: ({ title, text, interval }) => ({ title, text: text ?? null, config: { interval }, state: {} }),
  applyUpdate: (current, { title, text, interval }) => ({
    title,
    text: text ?? null,
    config: { ...current.config, interval },
  }),
});

export type MilestoneModel = ModelOf<typeof MilestoneType>;
