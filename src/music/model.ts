export const tracks = {
  'candle-piano': 'music.tracks.candle-piano',
  'snow-box': 'music.tracks.snow-box',
} as const

export type TrackId = keyof typeof tracks
export type AudioReference =
  | { kind: 'builtin'; key: TrackId }
  | { kind: 'session' | 'stored'; key: string }

export interface MusicSettings {
  enabled: boolean
  track: AudioReference
  volume: number
  muted: boolean
  rhythm: boolean
  loop: boolean
}

export function defaultMusic(): MusicSettings {
  return {
    enabled: true,
    track: { kind: 'builtin', key: 'candle-piano' },
    volume: 0.4,
    muted: false,
    rhythm: false,
    loop: true,
  }
}

export function volumeAt(value: unknown, fallback = 0.4) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback
}

export function normalizeMusic(input: unknown): MusicSettings {
  const initial = defaultMusic()
  if (!input || typeof input !== 'object') return initial
  const data = input as Partial<MusicSettings>
  const track = data.track
  if (track && typeof track.key === 'string') {
    if (track.kind === 'builtin' && Object.hasOwn(tracks, track.key)) {
      initial.track = { kind: 'builtin', key: track.key }
    } else if (
      (track.kind === 'session' || track.kind === 'stored') &&
      /^[a-z\d][a-z\d_-]{0,95}$/i.test(track.key)
    ) {
      initial.track = { kind: track.kind, key: track.key }
    }
  }
  return {
    ...initial,
    enabled: typeof data.enabled === 'boolean' ? data.enabled : initial.enabled,
    muted: typeof data.muted === 'boolean' ? data.muted : initial.muted,
    rhythm: data.rhythm === true,
    loop: typeof data.loop === 'boolean' ? data.loop : initial.loop,
    volume: volumeAt(data.volume),
  }
}

export function builtinAudio(key: TrackId) {
  return `${import.meta.env.BASE_URL}music/${key}.wav`
}
