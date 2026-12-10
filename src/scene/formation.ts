import { formationDuration, smoothStep } from './config'

export function formationAt(elapsed: number) {
  return {
    tree: Math.min(1, Math.max(0, elapsed / formationDuration)),
    ribbon: smoothStep(2.5, 4.45, elapsed) * 1.035,
    ornaments: smoothStep(3.48, 4.7, elapsed),
    star: smoothStep(4.5, 5.35, elapsed),
    rotation: smoothStep(4.9, formationDuration, elapsed),
    complete: elapsed >= formationDuration,
  }
}
