import { expect, it, vi } from 'vitest'
import { normalizeMusic } from './model'
import { createRhythm, envelope } from './rhythm'

it('requires an explicit opt-in and measures PCM energy even with opposite channel phase', () => {
  expect(normalizeMusic({}).rhythm).toBe(false)
  expect(normalizeMusic({ rhythm: 'true' }).rhythm).toBe(false)
  const samples = new Float32Array(300 * 7)
  samples.fill(0.25, 600, 1200)
  const values = envelope({
    length: samples.length,
    numberOfChannels: 2,
    getChannelData: (i) => (i ? samples.map((x) => -x) : samples),
  })
  expect(Array.from(values.slice(0, 2))).toEqual([0, 0])
  expect(values[2]).toBeGreaterThan(0)
  expect(values[3]).toBeCloseTo(1)
  expect(values[5]).toBeLessThan(values[4])
})

it('keeps a stale decode from driving the next track and never fetches cross-origin music', async () => {
  let finish!: () => void
  const ready = new Promise<void>((resolve) => {
    finish = resolve
  })
  const fetcher = vi.fn(async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(1),
  }))
  const decode = vi.fn(async () => {
    await ready
    return {
      duration: 1,
      length: 600,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(600).fill(1),
    }
  })
  vi.stubGlobal('fetch', fetcher)
  vi.stubGlobal('location', new URL('https://winter.test/'))
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = decode
    },
  )
  try {
    const r = createRhythm()
    r.configure('/a.wav')
    expect(r.sample(0, 1, 1)).toBe(0)
    await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce())
    r.configure('https://other.test/b.wav')
    expect(r.sample(0, 1, 1)).toBe(0)
    finish()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(r.sample(0, 1, 1)).toBe(0)
    expect(fetcher).toHaveBeenCalledOnce()
    r.configure('/c.wav')
    await vi.waitFor(() => expect(r.sample(0.025, 1, 0.25)).toBeCloseTo(0.5))
    expect(r.sample(0, 900, 1)).toBe(0)
    r.configure()
    expect(r.sample(0.025, 1, 1)).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
