import { stardust } from '../art/templates'
import type { FormationTimeline } from '../art/templates'
import { smoothStep } from './config'

export function formationAt(
  elapsed: number,
  timeline: FormationTimeline = stardust.timeline.formation,
) {
  return {
    tree: Math.min(1, Math.max(0, elapsed / timeline.duration)),
    ribbon: smoothStep(...timeline.ribbon, elapsed) * 1.035,
    ornaments: smoothStep(...timeline.ornaments, elapsed),
    star: smoothStep(...timeline.topper, elapsed),
    rotation: smoothStep(timeline.rotationStart, timeline.duration, elapsed),
    complete: elapsed >= timeline.duration,
  }
}
