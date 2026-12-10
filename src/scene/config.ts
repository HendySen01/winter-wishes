export const treeHeight = 4.65
export const formationDuration = 5.4
export const turnRate = 0.22

export const qualityProfiles = {
  desktop: {
    needles: 23500,
    snow: 430,
    dust: 2900,
    ribbon: 1650,
    pixelRatio: 1.65,
    pixelBudget: 2_650_000,
  },
  mobile: {
    needles: 13500,
    snow: 220,
    dust: 1450,
    ribbon: 900,
    pixelRatio: 1.35,
    pixelBudget: 660_000,
  },
} as const

export type SceneQuality =
  (typeof qualityProfiles)[keyof typeof qualityProfiles]

export function smoothStep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}
