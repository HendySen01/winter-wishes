export const audioSizeMiB = 20
export const audioMinutes = 15
export const audioAccept =
  '.mp3,.wav,.m4a,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/ogg'
export type AudioIssue = 'format' | 'size' | 'duration' | 'decode'

export interface LocalTrack {
  key: string
  url: string
  label: string
}

export function audioSignature(bytes: Uint8Array) {
  const text = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, end))
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav'
  if (text(0, 4) === 'OggS') return 'ogg'
  if (text(4, 8) === 'ftyp') return 'm4a'
  if (text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))
    return 'mp3'
}

export function createAudioResources() {
  const owned = new Map<string, string>()
  const pending = new Set<() => void>()
  let disposed = false

  function probe(url: string) {
    return new Promise<AudioIssue | undefined>((resolve) => {
      const audio = new Audio()
      const listeners = new AbortController()
      const cancel = () => finish('decode')
      let settled = false
      const timer = setTimeout(cancel, 12000)
      function finish(issue?: AudioIssue) {
        if (settled) return
        settled = true
        pending.delete(cancel)
        clearTimeout(timer)
        listeners.abort()
        audio.removeAttribute('src')
        audio.load()
        resolve(issue)
      }
      pending.add(cancel)
      const { signal } = listeners
      audio.preload = 'auto'
      audio.addEventListener(
        'loadedmetadata',
        () => {
          if (!Number.isFinite(audio.duration) || audio.duration <= 0)
            finish('decode')
          else if (audio.duration > audioMinutes * 60) finish('duration')
        },
        { signal },
      )
      audio.addEventListener('loadeddata', () => finish(), { signal })
      audio.addEventListener('error', cancel, { signal })
      audio.src = url
      audio.load()
    })
  }

  return {
    async prepare(
      file: File,
      options?: { skipLoadProbe?: boolean },
    ): Promise<LocalTrack | AudioIssue> {
      const suffix = file.name.split('.').pop()?.toLowerCase()
      const mime = file.type.split(';')[0].trim().toLowerCase()
      if (
        !suffix ||
        !['wav', 'mp3', 'm4a', 'ogg'].includes(suffix) ||
        (mime &&
          !mime.startsWith('audio/') &&
          mime !== 'application/ogg' &&
          mime !== 'video/mp4' &&
          mime !== 'application/octet-stream')
      )
        return 'format'
      if (file.size > audioSizeMiB * 1024 ** 2) return 'size'
      let url: string | undefined
      try {
        if (
          audioSignature(
            new Uint8Array(await file.slice(0, 12).arrayBuffer()),
          ) !== suffix ||
          disposed
        )
          return 'decode'
        if (options?.skipLoadProbe) {
          // Server-validated cloud audio skips loadeddata probing because
          // mobile WebKit restricts background audio preloading before gesture.
          if (mime) {
            const check = new Audio()
            if (
              typeof check.canPlayType === 'function' &&
              !check.canPlayType(mime)
            )
              return 'decode'
          }
          url = URL.createObjectURL(file)
        } else {
          url = URL.createObjectURL(file)
          const issue = await probe(url)
          if (issue || disposed) {
            URL.revokeObjectURL(url)
            return issue ?? 'decode'
          }
        }
        const key = Array.from(
          crypto.getRandomValues(new Uint32Array(4)),
          (part) => part.toString(16).padStart(8, '0'),
        ).join('')
        owned.set(key, url)
        return { key, url, label: file.name }
      } catch {
        if (url) URL.revokeObjectURL(url)
        return 'decode'
      }
    },
    rekey(from: string, to: string) {
      const url = owned.get(from)
      if (url) {
        owned.delete(from)
        owned.set(to, url)
      }
    },
    release(track: LocalTrack) {
      if (owned.delete(track.key)) URL.revokeObjectURL(track.url)
    },
    dispose() {
      disposed = true
      for (const cancel of pending) cancel()
      for (const url of owned.values()) URL.revokeObjectURL(url)
      owned.clear()
    },
  }
}
