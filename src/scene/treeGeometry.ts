import { Vector3 } from 'three'
import { treeHeight } from './config'

const tau = Math.PI * 2
const lowerBough = 0.34
const tiers = [
  [0.42, 14],
  [0.69, 13],
  [1.02, 13],
  [1.37, 12],
  [1.73, 10],
  [2.16, 9],
  [2.58, 8],
  [2.98, 7],
  [3.36, 6],
  [3.76, 5],
  [4.12, 4],
] as const

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function canopyRadius(y: number) {
  const height = Math.max(
    0,
    Math.min(1, (y - lowerBough) / (treeHeight - lowerBough)),
  )
  return 0.025 + 2.02 * Math.pow(1 - height, 1.11)
}

const branches = (() => {
  const random = seededRandom(701)
  return tiers.flatMap(([height, count], tier) =>
    Array.from({ length: count }, (_, index) => {
      const tip = height + (random() - 0.41) * 0.27
      return {
        tip,
        angle:
          ((index + (random() - 0.5) * 0.72) / count) * tau + tier * 2.39996,
        reach: canopyRadius(tip) * (0.71 + random() * 0.33),
        rise: 0.18 + random() * 0.24 + canopyRadius(tip) * 0.24,
        curve: (random() - 0.5) * 0.62,
        fan: 0.15 + random() * 0.16,
      }
    }),
  )
})()

export function sampleNeedle(random: () => number, target: Vector3) {
  if (random() < 0.33) {
    // A tapered volume fills the spaces where the foliage fans overlap.
    const y = lowerBough + (treeHeight - lowerBough) * Math.pow(random(), 1.67)
    const angle = random() * tau
    const radius = canopyRadius(y) * Math.sqrt(random()) * 0.93
    return target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  }

  const branch = branches[Math.floor(random() * branches.length)]
  const t = 0.13 + 0.87 * Math.pow(random(), 0.51)
  const fan = random() + random() - 1
  const thickness = (0.115 + branch.reach * 0.046) * Math.sin(Math.PI * t)
  const angle =
    branch.angle + branch.curve * t * t + fan * branch.fan * (1.04 - t)
  const radius = t * branch.reach
  const y =
    branch.tip +
    branch.rise * (1 - t) +
    (0.09 + branch.reach * 0.046) * Math.sin(Math.PI * t) +
    (random() + random() - 1) * (thickness + 0.043)
  return target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
}

export function ribbonPosition(t: number, target: Vector3) {
  const angle = t * tau * 4.65 + 0.32 + 0.16 * Math.sin(t * 12.4)
  const y = 0.5 + 4.08 * t + 0.065 * (1 - t) * Math.sin(angle + 0.85)
  const radius =
    canopyRadius(y) * (0.94 + 0.047 * Math.sin(angle * 2 + t * 6)) + 0.058
  return target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
}
