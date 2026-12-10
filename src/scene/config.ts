import { stardust } from '../art/templates'

export const treeHeight = 4.65
export const formationDuration = stardust.timeline.formation.duration
export const sceneAntialias = false

export const qualityProfiles = {
  ultra: {
    needles: 23500,
    snow: 430,
    dust: 2900,
    ribbon: 1650,
    pixelRatio: 1.65,
    pixelBudget: 2_650_000,
    textureEdge: 256,
    topperBevelSegments: 2,
  },
  standard: {
    needles: 13500,
    snow: 220,
    dust: 1450,
    ribbon: 900,
    pixelRatio: 1.35,
    pixelBudget: 660_000,
    textureEdge: 192,
    topperBevelSegments: 2,
  },
  lite: {
    needles: 7400,
    snow: 70,
    dust: 280,
    ribbon: 450,
    pixelRatio: 1,
    pixelBudget: 360_000,
    textureEdge: 128,
    topperBevelSegments: 1,
  },
} as const

export type Quality = keyof typeof qualityProfiles
export type SceneQuality = Record<
  keyof (typeof qualityProfiles)[Quality],
  number
>
export const qualityPolicies = { 'adaptive-particles': qualityProfiles }

export function smoothStep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}
