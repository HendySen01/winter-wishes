<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { changeLocale } from '../i18n'
import { locales } from '../i18n/locale'

const { t, locale } = useI18n({ useScope: 'global' })
const labels = {
  'zh-CN': { visible: '中文', name: 'language.chinese' },
  en: { visible: 'EN', name: 'language.english' },
} as const
</script>

<template>
  <div class="locale-switch" role="group" :aria-label="t('language.label')">
    <button
      v-for="option in locales"
      :key="option"
      type="button"
      :lang="option"
      :aria-label="t(labels[option].name)"
      :aria-pressed="locale === option"
      @click="changeLocale(option)"
    >
      {{ labels[option].visible }}
    </button>
  </div>
</template>
