<script lang="ts" setup>
import MyAccountHeader from '../components/MyAccountHeader.vue';
import { useUserAccountStore } from '../stores/user-account.store';
import { isMaxViewSize } from '@lyvely-next/ui';

const accountStore = useUserAccountStore();
if (!isMaxViewSize('sm')) {
  accountStore.showAccountDrawer = true;
}
</script>

<template>
  <suspense>
    <my-account-header />
  </suspense>
  <router-view></router-view>
</template>

<style scoped></style>
