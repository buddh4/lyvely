<script lang="ts" setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ContentDropdown, toContentDetails } from '@lyvely/web';
import { LyProgressBar } from '@lyvely/ui';
import { CalendarPlanItem, useCalendarPlanItemSort } from '@lyvely/calendar-plan/web';
import type { MilestoneModel } from '../../shared';
import { useMilestoneCalendarPlanStore } from '../milestones.store';
import { useMilestoneRelationsStore } from '../milestone-relations.store';

export interface IProps {
  model: MilestoneModel;
}

const props = defineProps<IProps>();
const milestoneStore = useMilestoneCalendarPlanStore();
const { selectTag } = milestoneStore;

const { moveUp, moveDown } = useCalendarPlanItemSort(props.model, milestoneStore);
const relationsStore = useMilestoneRelationsStore();
const progress = computed(() => relationsStore.getProgress(props.model.id));
const router = useRouter();
const toDetails = () => router.push(toContentDetails(props.model));
</script>

<template>
  <calendar-plan-item
    :model="model"
    @move-up="moveUp"
    @move-down="moveDown"
    @select-tag="selectTag">
    <template #menu>
      <content-dropdown :content="model" />
    </template>
    <template v-if="progress !== undefined" #rating>
      <div class="ml-auto w-40">
        <ly-progress-bar :progress="progress" class="cursor-pointer" @click="toDetails" />
      </div>
    </template>
  </calendar-plan-item>
</template>
