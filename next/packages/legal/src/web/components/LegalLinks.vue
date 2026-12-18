<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { LyLoader, LyMarkdownView, LyModal } from '@lyvely/ui';
import { useI18nStore, v2 } from '@lyvely/web';
import type { LegalSection, LegalSectionDetails } from '../../shared';
import { LEGAL_MODULE_ID } from '../../shared';
import type { legalModule } from '../../server';

const client = v2().module<typeof legalModule>(LEGAL_MODULE_ID);
const { locale } = useI18nStore();

const sections = ref<LegalSection[]>([]);
const showLegalModal = ref(false);
const activeSection = ref<LegalSection>();
const activeSectionDetails = ref<LegalSectionDetails>();
const details: Record<string, LegalSectionDetails> = {};
const loading = ref(false);

onMounted(async () => {
  sections.value = await client.sections({ locale });
});

async function setActiveSection(section: LegalSection) {
  activeSection.value = section;
  showLegalModal.value = true;

  if (!details[section.id]) {
    loading.value = true;
    details[section.id] = await client
      .details({ id: section.id, locale })
      .finally(() => (loading.value = false));
  }
  activeSectionDetails.value = details[section.id];
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-center gap-x-1">
    <template v-for="(section, index) in sections" :key="section.id">
      <span v-if="index > 0">&middot;</span>
      <a
        v-if="section.url"
        class="text-xs text-main"
        target="_blank"
        rel="noopener"
        :href="section.url">
        {{ section.label }}
      </a>
      <a v-else class="text-xs text-main" href="#" @click.prevent="setActiveSection(section)">{{
        section.label
      }}</a>
    </template>
  </div>
  <ly-modal
    v-model="showLegalModal"
    icon="lyvely"
    icon-class="text-lyvely"
    :is-loading="loading"
    :title="activeSection?.label || ''"
    :cancel-button="false"
    submit-button-text="common.close"
    width="4xl"
    @submit="showLegalModal = false">
    <ly-loader v-if="loading" />
    <template v-else-if="activeSectionDetails">
      <!-- HTML comes from the server configuration, which only operators can change. -->
      <div
        v-if="activeSectionDetails.format === 'html'"
        class="prose-sm"
        v-html="activeSectionDetails.content"></div>
      <ly-markdown-view v-else :md="activeSectionDetails.content ?? ''" />
    </template>
  </ly-modal>
</template>
