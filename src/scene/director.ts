import type { AvailableTemplate } from '../art/templates'

// Hidden and sealed surfaces reset the host frame timestamp. Viewer overlays
// keep the environment moving while the performance holds its place.
export function advanceFormation(
  elapsed: number,
  delta: number,
  duration: number,
  held: boolean,
) {
  return held ? elapsed : Math.min(duration, elapsed + delta)
}
export type CameraOwner = 'director' | 'manual' | 'free'
export function cameraDistance(
  track: AvailableTemplate['camera'],
  seconds: number,
) {
  for (let i = 1; i < track.length; i++) {
    const [end, b] = track[i]
    if (seconds > end) continue
    const [start, a] = track[i - 1]
    const t = Math.max(0, (seconds - start) / (end - start))
    return a + (b - a) * t * t * (3 - 2 * t)
  }
  return 1
}

export function createDirector(
  template: AvailableTemplate,
  enabled: boolean,
  manual = false,
) {
  const duration = template.timeline.formation.duration
  const [verse, title, blessing] = template.narrative
  return {
    setEnabled(value: boolean) {
      enabled = value
    },
    takeOver() {
      manual = true
    },
    replay() {
      manual = false
    },
    sample(elapsed: number, reduced = false) {
      const seconds = reduced
        ? duration
        : Math.min(duration, Math.max(0, elapsed))
      const owner: CameraOwner = manual
        ? 'manual'
        : enabled && seconds < duration
          ? 'director'
          : 'free'
      const cue =
        seconds >= blessing
          ? 'final'
          : seconds >= title
            ? 'title'
            : seconds >= verse
              ? 'verse'
              : 'opening'
      return {
        owner,
        progress: seconds / duration,
        distance:
          owner === 'director'
            ? cameraDistance(template.camera, seconds)
            : undefined,
        cue,
        lines:
          seconds < verse
            ? 0
            : Math.min(
                3,
                1 + Math.floor(((seconds - verse) * 3) / (title - verse)),
              ),
      }
    },
  }
}
export type Direction = ReturnType<ReturnType<typeof createDirector>['sample']>
