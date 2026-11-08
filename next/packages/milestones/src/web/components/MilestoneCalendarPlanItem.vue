<script lang="ts" setup>
import { ContentDropdown } from '@lyvely/web';
import { CalendarPlanItem, useCalendarPlanItemSort } from '@lyvely/calendar-plan/web';
import type { MilestoneModel } from '../../shared';
import { useMilestoneCalendarPlanStore } from '../milestones.store';

export interface IProps {
  model: MilestoneModel;
}

const props = defineProps<IProps>();
const milestoneStore = useMilestoneCalendarPlanStore();
const { selectTag } = milestoneStore;

const { moveUp, moveDown } = useCalendarPlanItemSort(props.model, milestoneStore);
</script>

<template>
  <calendar-plan-item :model="model" @move-up="moveUp" @move-down="moveDown" @select-tag="selectTag">
    <template #menu>
      <content-dropdown :content="model" />
    </template>
  </calendar-plan-item>
</template>
