// Decode a separate, downsampled copy. Never route or resume the media element.
const rate = 12000
const step = rate / 40
export const rhythmMinutes = 4

export function envelope(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData'>,
) {
  const channels = Array.from(
    { length: Math.min(2, buffer.numberOfChannels) },
    (_, i) => buffer.getChannelData(i),
  )
  const levels = new Float32Array(Math.ceil(buffer.length / step))
  let level = 0,
    peak = 0.012
  for (let n = 0; n < levels.length; n++) {
    const end = Math.min(buffer.length, (n + 1) * step)
    let sum = 0
    for (const data of channels)
      for (let i = n * step; i < end; i++) sum += data[i] * data[i]
    const rms = Math.sqrt(sum / (step * channels.length))
    level += (rms - level) * (rms > level ? 0.45 : 0.125)
    levels[n] = level
    peak = Math.max(peak, level)
  }
  for (let i = 0; i < levels.length; i++) levels[i] /= peak
  return levels
}

async function analyze(source: string, signal: AbortSignal) {
  const url = new URL(source, location.href)
  if (
    url.origin !== location.origin ||
    !['http:', 'https:', 'blob:'].includes(url.protocol)
  )
    return
  const response = await fetch(url, { signal, mode: 'same-origin' })
  if (!response.ok) return
  const bytes = await response.arrayBuffer()
  if (signal.aborted || bytes.byteLength > 20 * 1024 ** 2) return
  const decoder = new OfflineAudioContext(1, 1, rate)
  const pcm = await decoder.decodeAudioData(bytes)
  if (!signal.aborted && pcm.duration <= rhythmMinutes * 60)
    return envelope(pcm)
}

export function createRhythm() {
  let source: string | undefined
  let job: AbortController | undefined
  let levels: Float32Array | undefined
  let queue = Promise.resolve()
  function configure(next?: string) {
    if (next === source) return
    job?.abort()
    job = undefined
    levels = undefined
    source = next
  }
  return {
    configure,
    sample(seconds: number, duration: number, volume: number) {
      if (
        !source ||
        !(duration > 0 && duration <= rhythmMinutes * 60) ||
        typeof OfflineAudioContext === 'undefined'
      )
        return 0
      if (!job) {
        const track = source
        job = new AbortController()
        const { signal } = job
        // decodeAudioData cannot be aborted. Serialize and discard stale jobs.
        queue = queue
          .then(async () => {
            if (signal.aborted) return
            const result = await analyze(track, signal)
            if (!signal.aborted) levels = result
          })
          .catch(() => {
            /* Analysis is optional. Playback remains native. */
          })
      }
      if (!levels) return 0
      const t = seconds * 40,
        i = Math.floor(t)
      const a = levels[i] ?? 0,
        b = levels[i + 1] ?? a
      return (a + (b - a) * (t - i)) * Math.sqrt(volume)
    },
  }
}
