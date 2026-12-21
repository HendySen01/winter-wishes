<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { locale, t } = useI18n()
</script>

<template>
  <a
    class="privacy-link"
    :href="locale === 'en' ? '/privacy.html#en' : '/privacy.html#zh'"
    target="_blank"
    rel="noopener noreferrer"
    >{{ t('cloud.privacyLink') }}</a
  >
</template>

<style scoped>
.privacy-link {
  display: inline-block;
  color: inherit;
  font-size: 0.9em;
  line-height: 1.6;
  padding: 3px 0;
  text-underline-offset: 0.2em;
}
</style>
