import { describe, expect, it, vi } from 'vitest'
import { qualityProfiles } from './config'
import { chooseQuality, loadQuality, saveQuality } from './quality'

const desktop = {
  maxTextureSize: 16384,
  highPrecision: true,
  coarsePointer: false,
  pixels: 1440 * 900,
  threads: 8,
  memory: 8,
}

describe('rendering quality', () => {
  it('chooses a tier using GPU, viewport and available device information', () => {
    expect(chooseQuality('auto', desktop)).toBe('ultra')
    expect(chooseQuality('auto', { ...desktop, coarsePointer: true })).toBe(
      'standard',
    )
    expect(chooseQuality('auto', { ...desktop, memory: undefined })).toBe(
      'standard',
    )
    expect(chooseQuality('auto', { ...desktop, pixels: 320 * 568 })).toBe(
      'standard',
    )
    expect(chooseQuality('auto', { ...desktop, maxTextureSize: 2048 })).toBe(
      'lite',
    )
    expect(chooseQuality('auto', { ...desktop, highPrecision: false })).toBe(
      'lite',
    )
    expect(chooseQuality('lite', desktop)).toBe('lite')
  })

  it('lowers every particle budget, pixel budget and texture budget per tier', () => {
    const { ultra, standard, lite } = qualityProfiles
    for (const budget of [
      'needles',
      'snow',
      'dust',
      'ribbon',
      'pixelBudget',
      'pixelRatio',
      'textureEdge',
    ] as const) {
      expect(ultra[budget]).toBeGreaterThan(standard[budget])
      expect(standard[budget]).toBeGreaterThan(lite[budget])
      expect(lite[budget]).toBeGreaterThan(0)
    }
  })

  it('persists only a validated quality preference and tolerates storage failure', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
    }
    expect(loadQuality(storage)).toBe('auto')
    saveQuality('lite', storage)
    expect(loadQuality(storage)).toBe('lite')
    expect(loadQuality({ getItem: () => 'fallback' })).toBe('auto')
    const denied = vi.fn(() => {
      throw new Error('storage disabled')
    })
    expect(loadQuality({ getItem: denied })).toBe('auto')
    expect(() => saveQuality('standard', { setItem: denied })).not.toThrow()
  })
})
