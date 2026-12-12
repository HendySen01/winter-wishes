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
export const heartProfiles = {
  ultra: {
    needles: 32500,
    snow: 290,
    dust: 2450,
    ribbon: 4700,
    heart: 2200,
    trail: 1500,
    pixelRatio: 1.6,
    pixelBudget: 2350000,
    textureEdge: 256,
  },
  standard: {
    needles: 18400,
    snow: 155,
    dust: 1250,
    ribbon: 2700,
    heart: 1280,
    trail: 840,
    pixelRatio: 1.35,
    pixelBudget: 780000,
    textureEdge: 192,
  },
  lite: {
    needles: 8900,
    snow: 55,
    dust: 460,
    ribbon: 1280,
    heart: 620,
    trail: 360,
    pixelRatio: 1,
    pixelBudget: 400000,
    textureEdge: 128,
  },
} as const
export type HeartQuality = (typeof heartProfiles)[Quality]
export const crystalProfiles = {
  ultra: {
    needles: 2460,
    snow: 210,
    dust: 1650,
    ribbon: 1800,
    glints: 180,
    pixelRatio: 1.6,
    pixelBudget: 2200000,
    textureEdge: 256,
  },
  standard: {
    needles: 1530,
    snow: 125,
    dust: 980,
    ribbon: 1050,
    glints: 105,
    pixelRatio: 1.35,
    pixelBudget: 960000,
    textureEdge: 192,
  },
  lite: {
    needles: 790,
    snow: 52,
    dust: 360,
    ribbon: 560,
    glints: 55,
    pixelRatio: 1,
    pixelBudget: 490000,
    textureEdge: 128,
  },
} as const
export type CrystalQuality = (typeof crystalProfiles)[Quality]
export const qualityPolicies = {
  'faceted-ice': crystalProfiles,
  'adaptive-particles': qualityProfiles,
  'heart-particles': heartProfiles,
}

export function smoothStep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}
