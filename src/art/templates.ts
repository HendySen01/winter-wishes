import type { SceneSettings } from '../draft/model'

export const compositions = ['classic', 'cinema', 'immersive'] as const
export type Composition = (typeof compositions)[number]
export type TemplateId = 'stardust' | 'heart-of-light' | 'crystal'
export interface ArtSettings {
  id: TemplateId
  version: number
  composition: Composition
}

interface TemplateIdentity {
  id: TemplateId
  version: number
  name: { en: string; 'zh-CN': string }
  description: { en: string; 'zh-CN': string }
}

export interface FormationTimeline {
  duration: number
  ribbon: readonly [number, number]
  ornaments: readonly [number, number]
  photos: readonly [start: number, stagger: number, fade: number]
  topper: readonly [number, number]
  rotationStart: number
  pickAt: number
}

export interface AvailableTemplate extends TemplateIdentity {
  status: 'available'
  renderer: 'stardust'
  topper: 'open-star'
  preview: string
  defaults: Omit<SceneSettings, 'treePrimary' | 'treeSecondary' | 'ribbonColor'>
  customizes: readonly ['palette', 'tree', 'ribbon', 'environment', 'rotation']
  compositions: readonly Composition[]
  defaultComposition: Composition
  cinema: { minWidth: number; minAspect: number }
  timeline: {
    opening: 'envelope'
    openingMs: number
    formation: FormationTimeline
  }
  quality: 'adaptive-particles'
  fallback: 'stardust-illustration'
}

type Template = AvailableTemplate | (TemplateIdentity & { status: 'planned' })

export const stardust = {
  id: 'stardust',
  version: 1,
  status: 'available',
  name: { en: 'Stardust', 'zh-CN': '星尘回忆' },
  description: {
    en: 'Warm starlight, an airy canopy and photos threaded through a rose-gold ribbon.',
    'zh-CN': '暖色星尘聚成轻盈树冠，玫瑰金光带绕过枝间的照片。',
  },
  preview: '/templates/stardust.webp',
  renderer: 'stardust',
  topper: 'open-star',
  defaults: {
    theme: 'rose',
    treeScale: 1,
    treeBrightness: 1,
    treeDensity: 1,
    ribbonVisible: true,
    ribbonBrightness: 1,
    ribbonWidth: 1,
    snowVisible: true,
    snowDensity: 1,
    snowSize: 1,
    snowSpeed: 1,
    snowOpacity: 1,
    dustVisible: true,
    dustBrightness: 1,
    rotationSpeed: 0.22,
  },
  customizes: ['palette', 'tree', 'ribbon', 'environment', 'rotation'],
  compositions,
  defaultComposition: 'classic',
  cinema: { minWidth: 720, minAspect: 0.95 },
  timeline: {
    opening: 'envelope',
    openingMs: 1050,
    formation: {
      duration: 5.4,
      ribbon: [2.5, 4.45],
      ornaments: [3.48, 4.7],
      photos: [3.63, 1.14, 0.58],
      topper: [4.5, 5.35],
      rotationStart: 4.9,
      pickAt: 4.72,
    },
  },
  quality: 'adaptive-particles',
  fallback: 'stardust-illustration',
} as const satisfies AvailableTemplate

export const templates: Readonly<Record<TemplateId, Template>> = {
  stardust,
  'heart-of-light': {
    id: 'heart-of-light',
    version: 1,
    status: 'planned',
    name: { en: 'Heart of Light', 'zh-CN': '心动之光' },
    description: {
      en: 'A pink and pearl-white display with a particle heart.',
      'zh-CN': '粉白流光与粒子爱心。',
    },
  },
  crystal: {
    id: 'crystal',
    version: 1,
    status: 'planned',
    name: { en: 'Crystal', 'zh-CN': '冰晶之梦' },
    description: {
      en: 'A tree of ice crystals and glinting branches.',
      'zh-CN': '立体冰晶与闪亮的枝梢。',
    },
  },
}

export function availableTemplate(id: unknown) {
  if (typeof id !== 'string' || !Object.hasOwn(templates, id)) return
  const template = templates[id as TemplateId]
  if (template.status === 'available') return template
}

export function resolveTemplate(art: { id?: unknown; version?: unknown }) {
  const template = availableTemplate(art.id)
  return template && template.version === art.version ? template : stardust
}

export function normalizeArt(input: Record<string, unknown>): ArtSettings {
  const template = resolveTemplate(input)
  const composition = template.compositions.find(
    (value) => value === input.composition,
  )
  return {
    id: template.id,
    version: template.version,
    composition: composition ?? template.defaultComposition,
  }
}

export function usesCinemaSplit(
  composition: Composition,
  width: number,
  height: number,
  policy = stardust.cinema as AvailableTemplate['cinema'],
) {
  return (
    composition === 'cinema' &&
    width >= policy.minWidth &&
    width >= height * policy.minAspect
  )
}
