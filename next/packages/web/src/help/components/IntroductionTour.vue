<script lang="ts" setup>
import 'intro.js/minified/introjs.min.css';
import { storeToRefs } from 'pinia';
import { translate } from '../../i18n';
import { useIntroductionTourStore } from '../stores';
import HelpTour from './HelpTour.vue';

const introductionTourStore = useIntroductionTourStore();
const { active } = storeToRefs(introductionTourStore);

const steps = [
  {
    element: document.querySelector('[data-id="workspace-combo-button"]')!,
    title: translate('help.intro.workspace_combo_button_title'),
    intro: `<p>${translate('help.intro.workspace_combo_button1')}</p>
            <p>${translate('help.intro.workspace_combo_button2')}</p>
            <p>${translate('help.intro.workspace_combo_button3')}</p>`,
    position: 'bottom',
  },
  {
    element: document.querySelector('[data-id="workspace-drawer"]')!,
    title: translate('help.intro.workspace_sidebar_title'),
    intro: `<p>${translate('help.intro.workspace_sidebar1')}</p>
            <p>${translate('help.intro.workspace_sidebar2')}</p>`,
    position: 'right',
  },
  {
    element: document.querySelector("[data-id='workspace-breadcrumb']")!,
    title: translate('help.intro.workspace_breadcrumb_title'),
    intro: `<p>${translate('help.intro.workspace_breadcrumb')}</p>`,
    position: 'bottom',
  },
  {
    element: document.querySelector("[data-id='btn-account-drawer']")!,
    title: translate('help.intro.account_menu_title'),
    intro: `<p>${translate('help.intro.account_menu')}</p>`,
    position: 'bottom',
  },
] as Array<any>;

// Note: Somehow we need the hidden div, otherwise the modelValue is not synced.
</script>

<template>
  <help-tour v-model="active" :steps="steps" />
  <div class="hidden"></div>
</template>

<style scoped></style>
