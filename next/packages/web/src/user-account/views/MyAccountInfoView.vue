<script lang="ts" setup>
import { useAuthStore } from '../../auth/stores/auth.store';
import { t } from '../../i18n';
import { storeToRefs } from 'pinia';

const { user } = storeToRefs(useAuthStore());
</script>

<template>
  <ly-list-page v-if="user" title="user-account.my-account.info.label" class="mb-2" icon="info">
    <table class="w-full border-collapse rounded bg-main text-sm">
      <tr>
        <th class="border-b border-divide p-3 text-left">
          {{ t('user-account.my-account.info.username') }}
        </th>
        <td class="border-b border-divide p-3 text-left">
          {{ user.displayName }}
        </td>
      </tr>
      <tr>
        <th class="border-b border-divide p-3 text-left">
          {{ t('user-account.my-account.info.email') }}
        </th>
        <td class="border-b border-divide p-3 text-left">
          {{ user.email }}
        </td>
      </tr>
      <tr>
        <th class="border-b border-divide p-3 text-left">
          {{ t('user-account.my-account.info.member-since') }}
        </th>
        <td class="border-b border-divide p-3 text-left">
          <ly-formatted-date :date="user.createdAt" />
        </td>
      </tr>
      <tr>
        <th class="p-3 text-left">
          {{ t('user-account.my-account.info.locale') }}
        </th>
        <td class="bg-main p-3 text-left">
          {{ user.locale }}
        </td>
      </tr>
    </table>
  </ly-list-page>
</template>

<style scoped></style>
