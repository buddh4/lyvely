<script lang="ts" setup>
import { LyIcon, LyTabMenu, LyTabMenuEntry } from '@lyvely/ui';
import { t } from '@lyvely/web';
import { ROUTE_MILESTONES_HOME_NAME } from '../milestones.constants';
</script>

<template>
  <ly-tab-menu>
    <ly-tab-menu-entry aria-controls="calendar-plan" :to="{ name: ROUTE_MILESTONES_HOME_NAME }">
      <div class="flex items-center justify-center gap-2">
        <ly-icon name="target" />
        <span>
          {{ t('milestones.title') }}
        </span>
      </div>
    </ly-tab-menu-entry>
  </ly-tab-menu>
</template>
