import type { Quality } from './config'

export type QualityPreference = 'auto' | Quality
const key = 'winter-wishes.quality'
const preferences = ['auto', 'ultra', 'standard', 'lite']

export function isQualityPreference(value: string): value is QualityPreference {
  return preferences.includes(value)
}

export function loadQuality(
  storage?: Pick<Storage, 'getItem'>,
): QualityPreference {
  try {
    const value = (storage ?? localStorage).getItem(key)
    if (value && isQualityPreference(value)) return value
  } catch {
    // Storage may be disabled.
  }
  return 'auto'
}

export function saveQuality(
  value: QualityPreference,
  storage?: Pick<Storage, 'setItem'>,
) {
  try {
    ;(storage ?? localStorage).setItem(key, value)
  } catch {
    // The current session still uses the selected preference.
  }
}

interface Capabilities {
  maxTextureSize: number
  highPrecision: boolean
  coarsePointer: boolean
  pixels: number
  threads?: number
  memory?: number
}

export function chooseQuality(
  preference: QualityPreference,
  device: Capabilities,
): Quality {
  if (preference !== 'auto') return preference
  if (
    device.maxTextureSize < 4096 ||
    !device.highPrecision ||
    (device.threads && device.threads <= 2) ||
    (device.memory && device.memory <= 2)
  )
    return 'lite'
  if (
    !device.coarsePointer &&
    device.pixels >= 720_000 &&
    device.maxTextureSize >= 8192 &&
    (device.threads ?? 0) >= 8 &&
    (device.memory ?? 0) >= 8
  )
    return 'ultra'
  return 'standard'
}
