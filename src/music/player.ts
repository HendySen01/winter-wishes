import { createRhythm } from './rhythm'
import { volumeAt } from './model'
import type { MusicSettings } from './model'

export type PlaybackStatus =
  'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'unavailable'

export interface Playback {
  status: PlaybackStatus
  wantsPlayback: boolean
  volume: number
  volumeAdjustable: boolean
  muted: boolean
}

export function createMusicPlayer(
  change: (state: Playback) => void,
  audio = new Audio(),
) {
  const rhythm = createRhythm()
  const events = new AbortController()
  audio.preload = 'none'
  let volumeAdjustable = false
  try {
    audio.volume = 0.4
    volumeAdjustable = audio.volume === 0.4
  } catch {
    // Some devices expose media volume as read-only.
  }
  let state: Playback = {
    status: 'idle',
    wantsPlayback: false,
    volume: audio.volume,
    volumeAdjustable,
    muted: false,
  }
  let source: string | undefined
  let sequence = 0
  let resume = false
  let disposed = false

  function update(next: Partial<Playback>) {
    state = { ...state, ...next }
    change(state)
  }

  function pause(rewind = false) {
    sequence++
    resume = false
    audio.pause()
    if (rewind && source) audio.currentTime = 0
    update({
      wantsPlayback: false,
      status: source ? (rewind ? 'idle' : 'paused') : 'idle',
    })
  }

  function configure(next: string | undefined, settings: MusicSettings) {
    rhythm.configure(settings.rhythm && settings.enabled ? next : undefined)
    if (source !== next) {
      pause()
      source = next
      if (source) audio.src = source
      else {
        audio.removeAttribute('src')
        audio.load()
      }
      update({ status: !source && settings.enabled ? 'unavailable' : 'idle' })
    } else if (!source) {
      update({ status: settings.enabled ? 'unavailable' : 'idle' })
    }
    if (volumeAdjustable) audio.volume = settings.volume
    audio.muted = settings.muted
    audio.loop = settings.loop
    update({ volume: audio.volume, muted: audio.muted })
  }

  async function play() {
    if (disposed || state.wantsPlayback) return
    if (!source) {
      update({ status: 'unavailable' })
      return
    }
    const attempt = ++sequence
    update({ status: 'loading', wantsPlayback: true })
    try {
      await audio.play()
      if (attempt === sequence && !audio.paused) update({ status: 'playing' })
    } catch (error) {
      if (attempt !== sequence || disposed) return
      update({
        status:
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'blocked'
            : 'unavailable',
        wantsPlayback: false,
      })
    }
  }

  const { signal } = events
  audio.addEventListener(
    'playing',
    () => {
      if (state.wantsPlayback && !audio.paused) update({ status: 'playing' })
    },
    { signal },
  )
  audio.addEventListener(
    'waiting',
    () => {
      if (state.wantsPlayback && !audio.paused) update({ status: 'loading' })
    },
    { signal },
  )
  audio.addEventListener(
    'pause',
    () => {
      if (state.wantsPlayback && audio.paused && !audio.ended) {
        sequence++
        update({ status: 'paused', wantsPlayback: false })
      }
    },
    { signal },
  )
  audio.addEventListener(
    'ended',
    () => update({ status: 'paused', wantsPlayback: false }),
    { signal },
  )
  audio.addEventListener(
    'error',
    () => {
      if (source && audio.error)
        update({ status: 'unavailable', wantsPlayback: false })
    },
    { signal },
  )

  return {
    rhythm() {
      if (
        disposed ||
        state.status !== 'playing' ||
        !state.wantsPlayback ||
        audio.paused ||
        audio.muted ||
        !audio.volume ||
        audio.seeking ||
        audio.ended
      )
        return 0
      return rhythm.sample(audio.currentTime, audio.duration, audio.volume)
    },
    configure,
    play,
    pause,
    toggle() {
      if (state.wantsPlayback) pause()
      else void play()
    },
    visible(value: boolean) {
      if (!value) {
        if (!state.wantsPlayback) return
        pause()
        resume = true
      } else if (resume) {
        resume = false
        void play()
      }
    },
    volume(value: number) {
      if (!volumeAdjustable) return
      audio.volume = volumeAt(value)
      update({ volume: audio.volume })
    },
    mute(value: boolean) {
      audio.muted = value
      update({ muted: value })
    },
    dispose() {
      if (disposed) return
      disposed = true
      rhythm.configure()
      events.abort()
      pause(true)
      source = undefined
      audio.removeAttribute('src')
      audio.load()
    },
  }
}
