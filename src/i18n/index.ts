import { watchEffect } from 'vue'
import { createI18n } from 'vue-i18n'
import en from './messages/en'
import zh from './messages/zh-CN'
import { fallbackLocale, saveLocale, selectLocale } from './locale'
import type { Locale } from './locale'

const getStorage = () => window.localStorage
const locale = selectLocale(
  getStorage,
  navigator.languages?.[0] || navigator.language,
)

export const i18n = createI18n({
  legacy: false,
  globalInjection: false,
  locale,
  fallbackLocale,
  messages: { en, 'zh-CN': zh },
})

export function changeLocale(value: Locale) {
  i18n.global.locale.value = value
  saveLocale(getStorage, value)
}

export function useLocalizedDocument() {
  watchEffect(() => {
    document.documentElement.lang = i18n.global.locale.value
    document.title = i18n.global.t('meta.title')
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', i18n.global.t('meta.description'))
  })
}
