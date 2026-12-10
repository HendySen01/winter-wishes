export const locales = ['zh-CN', 'en'] as const
export type Locale = (typeof locales)[number]
export const localeStorageKey = 'winter-wishes.locale'
export const fallbackLocale: Locale = 'en'

type LocaleStorage = () => Pick<Storage, 'getItem' | 'setItem'>

function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh-CN'
}

export function selectLocale(
  getStorage: LocaleStorage,
  browserLanguage?: string,
): Locale {
  try {
    const saved = getStorage().getItem(localeStorageKey)
    if (isLocale(saved)) return saved
  } catch {
    // Storage access can be denied before getItem is called.
  }
  return /^zh(?:-|$)/i.test(browserLanguage?.trim() ?? '')
    ? 'zh-CN'
    : fallbackLocale
}

export function saveLocale(getStorage: LocaleStorage, locale: unknown) {
  if (!isLocale(locale)) return false
  try {
    getStorage().setItem(localeStorageKey, locale)
    return true
  } catch {
    return false
  }
}
