<script lang="ts" setup>
import { computed } from 'vue';
import Draggable from 'vuedraggable';
import type { CalendarInterval } from '@lyvely/dates';
import { CalendarPlanSection } from '@lyvely/calendar-plan/web';
import { useMilestoneCalendarPlanStore } from '../milestones.store';
import MilestoneCalendarPlanItem from './MilestoneCalendarPlanItem.vue';

export interface IProps {
  interval: CalendarInterval;
}

const props = defineProps<IProps>();

const milestonePlanStore = useMilestoneCalendarPlanStore();
const { sort } = milestonePlanStore;

const milestones = computed(() => milestonePlanStore.getModels(props.interval));

const addEntry = () => milestonePlanStore.createItem(props.interval);
</script>

<template>
  <calendar-plan-section
    :interval="interval"
    :count="milestones.length"
    create-button-title="milestones.create.title"
    @create="addEntry">
    <draggable
      :list="milestones"
      tag="div"
      drag-class="bg-main"
      class="divide-y divide-divide"
      :data-calendar-interval="interval"
      group="milestones"
      handle=".item-drag-button"
      item-key="id"
      @end="sort">
      <template #item="{ element }">
        <div data-draggable>
          <milestone-calendar-plan-item :model="element" />
        </div>
      </template>
    </draggable>
  </calendar-plan-section>
</template>
