import { describe, expect, it, vi } from 'vitest'
import { localeStorageKey, saveLocale, selectLocale } from './locale'

function memoryStorage(initial: string | null = null) {
  const values = new Map(initial === null ? [] : [[localeStorageKey, initial]])
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value)
    }),
  }
}

describe('locale preferences', () => {
  it('uses a valid saved locale before the browser preference', () => {
    expect(selectLocale(() => memoryStorage('en'), 'zh-HK')).toBe('en')
    expect(selectLocale(() => memoryStorage('zh-CN'), 'en-US')).toBe('zh-CN')
  })

  it.each(['zh', 'ZH-cn', 'zh-Hant-TW', 'zh-HK'])(
    'recognizes %s as Chinese',
    (language) => {
      expect(selectLocale(() => memoryStorage('fr'), language)).toBe('zh-CN')
    },
  )

  it.each([undefined, 'fr-FR', 'en-GB', 'zhx'])(
    'falls back to English for %s',
    (language) => {
      expect(selectLocale(() => memoryStorage('EN'), language)).toBe('en')
    },
  )

  it('writes only supported locales under the project key', () => {
    const storage = memoryStorage()
    expect(saveLocale(() => storage, 'zh-TW')).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(saveLocale(() => storage, 'zh-CN')).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith(
      'winter-wishes.locale',
      'zh-CN',
    )
    expect(selectLocale(() => storage, 'en-US')).toBe('zh-CN')
  })

  it('handles access and write failures without interrupting the session', () => {
    const blocked = () => {
      throw new Error('Storage blocked')
    }
    const readOnly = { ...memoryStorage('zh-CN'), setItem: vi.fn(blocked) }
    expect(selectLocale(blocked, 'zh-SG')).toBe('zh-CN')
    expect(saveLocale(blocked, 'en')).toBe(false)
    expect(saveLocale(() => readOnly, 'en')).toBe(false)
    expect(selectLocale(() => readOnly, 'en')).toBe('zh-CN')
  })
})
