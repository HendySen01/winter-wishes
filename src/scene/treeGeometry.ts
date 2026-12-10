import { Vector3 } from 'three'
import { treeHeight } from './config'

const tau = Math.PI * 2
const branches = [
  { tip: 0.34, root: 1.65, radius: 2.16, boughs: 12 },
  { tip: 0.96, root: 2.24, radius: 1.78, boughs: 11 },
  { tip: 1.62, root: 2.83, radius: 1.43, boughs: 10 },
  { tip: 2.19, root: 3.31, radius: 1.17, boughs: 9 },
  { tip: 2.75, root: 3.68, radius: 0.93, boughs: 8 },
  { tip: 3.23, root: 4.02, radius: 0.72, boughs: 7 },
  { tip: 3.64, root: 4.33, radius: 0.5, boughs: 6 },
  { tip: 4.02, root: treeHeight, radius: 0.31, boughs: 5 },
]
const population = [0.23, 0.2, 0.167, 0.135, 0.106, 0.079, 0.052, 0.031]

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function sampleNeedle(random: () => number, target: Vector3) {
  let weight = random()
  let level = 0
  while (level < branches.length - 1 && weight > population[level]) {
    weight -= population[level]
    level++
  }
  const branch = branches[level]
  const bough = Math.floor(random() * branch.boughs)
  const center = (bough / branch.boughs) * tau + level * 0.43
  const t = 0.04 + 0.96 * Math.pow(random(), 0.63)
  const fan = (random() + random() - 1) * (0.48 - 0.24 * t)
  const angle = center + fan + 0.16 * t * Math.sin(bough * 5.27 + level)
  const radius =
    t *
    branch.radius *
    (0.89 + 0.11 * Math.sin(bough * 7.23 + level) + 0.13 * random())
  const y =
    branch.root -
    (branch.root - branch.tip) * Math.pow(t, 0.53) +
    0.12 * t * t +
    (random() + random() - 1) * (0.3 - t * 0.16)
  return target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
}

export function ribbonPosition(t: number, target: Vector3) {
  const angle = t * tau * 5.15 + 0.48
  const radius = 2.17 * Math.pow(1 - t, 0.93) + 0.07 + Math.sin(t * 31) * 0.036
  return target.set(
    Math.cos(angle) * radius,
    0.49 + 4.12 * t + 0.034 * Math.sin(angle * 2),
    Math.sin(angle) * radius,
  )
}
