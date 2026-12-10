import { describe, expect, it, vi } from 'vitest'
import { defaultDraft, normalizeDraft } from '../draft/model'
import { defaultMusic, normalizeMusic } from './model'
import { createMusicPlayer } from './player'
import type { Playback } from './player'
import { audioSignature } from './resources'

class Media extends EventTarget {
  src = ''
  paused = true
  ended = false
  currentTime = 0
  volume = 0.4
  muted = false
  loop = false
  play = vi.fn(async () => {
    this.paused = false
  })
  pause() {
    this.paused = true
  }
  removeAttribute() {
    this.src = ''
  }
  load() {}
}

function setup(media = new Media()) {
  let state: Playback | undefined
  const player = createMusicPlayer(
    (next) => {
      state = next
    },
    media as unknown as HTMLAudioElement,
  )
  player.configure('/test.wav', defaultMusic())
  return { media, player, status: () => state?.status, state: () => state }
}

describe('draft music and browser player', () => {
  it('extends older v1 drafts with defaults and constrains malformed settings', () => {
    const { version, card, scene, memories } = defaultDraft()
    expect(normalizeDraft({ version, card, scene, memories }).music).toEqual(
      defaultMusic(),
    )
    expect(
      normalizeDraft({ version, opening: { motion: false } }).opening.motion,
    ).toBe(false)
    expect(
      normalizeMusic({
        enabled: false,
        volume: 11,
        track: { kind: 'session', key: 'blob:abc' },
      }),
    ).toMatchObject({ enabled: false, volume: 1, track: defaultMusic().track })
    expect(normalizeMusic({ volume: Infinity }).volume).toBe(0.4)
    expect(
      normalizeMusic({ track: { kind: 'stored', key: 'track-16' } }).track.key,
    ).toBe('track-16')
  })

  it('exposes blocked playback with manual retry', async () => {
    const { media, player, status } = setup()
    media.play.mockRejectedValueOnce(
      new DOMException('blocked', 'NotAllowedError'),
    )
    await player.play()
    expect(status()).toBe('blocked')
    expect(media.play).toHaveBeenCalledOnce()
    await player.play()
    expect(status()).toBe('playing')
    player.dispose()
  })

  it('reports unavailable audio separately from blocked playback', async () => {
    const { media, player, state } = setup()
    media.play.mockRejectedValueOnce(
      new DOMException('Unsupported', 'NotSupportedError'),
    )
    await player.play()
    expect(state()).toMatchObject({
      status: 'unavailable',
      wantsPlayback: false,
    })
    player.dispose()
  })

  it('leaves system volume alone when media volume writes are ignored', () => {
    const device = new Media()
    Object.defineProperty(device, 'volume', { get: () => 1, set: () => {} })
    const { player, state } = setup(device)
    player.volume(0.2)
    expect(state()).toMatchObject({ volume: 1, volumeAdjustable: false })
    player.mute(true)
    expect(device.muted).toBe(true)
    player.dispose()
  })

  it('ignores stale play resolution after replacing the track', async () => {
    const { media, player, status } = setup()
    let finish!: () => void
    media.play.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const opening = player.play()
    player.configure('/next.wav', defaultMusic())
    finish()
    await opening
    expect(media.src).toBe('/next.wav')
    expect(status()).toBe('idle')
    player.dispose()
    expect(media.src).toBe('')
  })

  it('pauses in background, resumes in place and clears intent on returning to the editor', async () => {
    const { media, player, status } = setup()
    await player.play()
    media.currentTime = 12
    player.visible(false)
    expect(status()).toBe('paused')
    player.visible(true)
    await Promise.resolve()
    expect(media.currentTime).toBe(12)
    expect(status()).toBe('playing')
    player.pause(true)
    expect(media.currentTime).toBe(0)
    expect(status()).toBe('idle')
  })

  it('uses audio container signatures rather than filename alone', () => {
    const bytes = (value: string) => new TextEncoder().encode(value)
    expect(audioSignature(bytes('RIFF1234WAVE'))).toBe('wav')
    expect(audioSignature(bytes('OggS'))).toBe('ogg')
    expect(audioSignature(bytes('1234ftypM4A '))).toBe('m4a')
    expect(audioSignature(bytes('ID3'))).toBe('mp3')
    expect(audioSignature(bytes('not audio'))).toBeUndefined()
  })
})
