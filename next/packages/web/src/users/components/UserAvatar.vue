<script lang="ts" setup>
import { computed } from 'vue';
import { useAuthStore } from '../../auth/stores/auth.store';

withDefaults(
  defineProps<{
    border?: boolean;
  }>(),
  {
    border: true,
  }
);

const user = computed(() => useAuthStore().user);
</script>

<template>
  <ly-avatar
    v-if="user"
    :avatar="user.avatar ?? undefined"
    :name="user.displayName"
    :guid="user.id"
    :border="border" />
  <ly-icon v-else name="guest" />
</template>

<style scoped></style>
