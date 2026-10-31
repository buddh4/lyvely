<script lang="ts" setup>
import { useProfileMenu } from '../../composables';
import { MENU_PROFILE_SETTINGS } from '../../profile.constants';
import { LyTabMenuEntry } from '@lyvely-next/ui';

const { enabledMenuEntries } = useProfileMenu(MENU_PROFILE_SETTINGS);
</script>

<template>
  <div class="flex gap-1 overflow-auto pb-2 text-xs md:mx-2 md:pb-5 md:text-sm">
    <ly-tab-menu-entry
      v-for="menuEntry in enabledMenuEntries"
      :key="menuEntry.id"
      :entry="menuEntry"
      aria-controls="profile-settings-content" />
  </div>
</template>

<style lang="postcss"></style>
