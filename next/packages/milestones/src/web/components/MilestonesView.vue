<script setup lang="ts">
import { LyContentRoot } from '@lyvely/ui';
import MilestoneCalendarPlan from './MilestoneCalendarPlan.vue';
import MilestonesNavigation from './MilestonesNavigation.vue';
</script>

<template>
  <ly-content-root>
    <milestones-navigation class="md:hidden" />
    <milestone-calendar-plan />
  </ly-content-root>
</template>
