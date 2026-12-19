import type { SceneSettings } from '../draft/model.js'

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

type Rendering =
  | {
      renderer: 'crystal'
      topper: 'snowflake'
      quality: 'faceted-ice'
      fallback: 'crystal-illustration'
    }
  | {
      renderer: 'stardust'
      topper: 'open-star'
      quality: 'adaptive-particles'
      fallback: 'stardust-illustration'
    }
  | {
      renderer: 'heart-of-light'
      topper: 'heart'
      quality: 'heart-particles'
      fallback: 'heart-illustration'
    }

export type AvailableTemplate = TemplateIdentity &
  Rendering & {
    status: 'available'
    palette?: Pick<
      SceneSettings,
      'treePrimary' | 'treeSecondary' | 'ribbonColor'
    >
    preview: string
    defaults: Omit<
      SceneSettings,
      'treePrimary' | 'treeSecondary' | 'ribbonColor'
    >
    customizes: readonly [
      'palette',
      'tree',
      'ribbon',
      'environment',
      'rotation',
    ]
    compositions: readonly Composition[]
    defaultComposition: Composition
    cinema: { minWidth: number; minAspect: number }
    camera: readonly (readonly [seconds: number, distance: number])[]
    narrative: readonly [verse: number, title: number, blessing: number]
    timeline: {
      opening: 'envelope' | 'box'
      openingMs: number
      formation: FormationTimeline
    }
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
  camera: [
    [0, 1.14],
    [4.5, 1.015],
    [5.4, 1],
  ],
  narrative: [1.1, 3.8, 4.65],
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

export const heartOfLight = {
  id: 'heart-of-light',
  version: 1,
  status: 'available',
  name: { en: 'Heart of Light', 'zh-CN': '心动之光' },
  description: {
    en: 'A gift opens into a spiral of rose light. Feathered branches bloom beneath a beating heart.',
    'zh-CN': '礼盒里飞出一束玫瑰色的光，枝梢层层舒展，树顶亮起一颗跳动的心。',
  },
  preview: '/templates/heart-of-light.webp',
  renderer: 'heart-of-light',
  topper: 'heart',
  palette: {
    treePrimary: '#ff629c',
    treeSecondary: '#fff1e4',
    ribbonColor: '#ffadc8',
  },
  defaults: {
    ...stardust.defaults,
    rotationSpeed: 0.105,
    snowSpeed: 0.65,
    snowOpacity: 0.75,
  },
  customizes: stardust.customizes,
  compositions,
  defaultComposition: 'cinema',
  cinema: stardust.cinema,
  camera: [
    [0, 1.04],
    [2.45, 1.16],
    [6.95, 1.035],
    [7.95, 1],
    [9.2, 1],
  ],
  narrative: [2.45, 6.95, 8],
  timeline: {
    opening: 'box',
    openingMs: 1600,
    formation: {
      duration: 9.2,
      ribbon: [5.65, 7.75],
      ornaments: [6.5, 7.6],
      photos: [7.72, 0.82, 0.6],
      topper: [6.95, 7.95],
      rotationStart: 8,
      pickAt: 9.2,
    },
  },
  quality: 'heart-particles',
  fallback: 'heart-illustration',
} as const satisfies AvailableTemplate

export const crystal = {
  id: 'crystal',
  version: 1,
  status: 'available',
  name: { en: 'Crystal', 'zh-CN': '冰晶之梦' },
  description: {
    en: 'Rose quartz branches grow, drift apart and gather again beneath a snowflake.',
    'zh-CN': '粉晶枝梢层层凝结，碎成一场雪，又在雪花下重聚。',
  },
  preview: '/templates/crystal.webp',
  renderer: 'crystal',
  topper: 'snowflake',
  camera: [
    [0, 1.16],
    [4.7, 1.025],
    [6.55, 1.26],
    [7.15, 1.26],
    [9.7, 1],
    [10.8, 1],
  ],
  narrative: [1.6, 8.65, 9.7],
  quality: 'faceted-ice',
  fallback: 'crystal-illustration',
  palette: {
    treePrimary: '#ff94bd',
    treeSecondary: '#eaf9ff',
    ribbonColor: '#ffd1e7',
  },
  defaults: {
    ...stardust.defaults,
    rotationSpeed: 0.085,
    snowSpeed: 0.45,
    snowOpacity: 0.65,
    dustBrightness: 0.75,
  },
  customizes: stardust.customizes,
  compositions,
  defaultComposition: 'cinema',
  cinema: stardust.cinema,
  timeline: {
    opening: 'box',
    openingMs: 1600,
    formation: {
      duration: 10.8,
      ribbon: [8.4, 10.25],
      ornaments: [0.1, 1.2],
      photos: [9.15, 0.9, 0.68],
      topper: [8.65, 9.7],
      rotationStart: 9.2,
      pickAt: 10.8,
    },
  },
} as const satisfies AvailableTemplate

export const templates: Readonly<Record<TemplateId, Template>> = {
  stardust,
  'heart-of-light': heartOfLight,
  crystal,
}

export function availableTemplate(id: unknown) {
  if (typeof id !== 'string' || !Object.hasOwn(templates, id)) return
  const template = templates[id as TemplateId]
  if (template.status === 'available') return template
}

export function resolveTemplate(art: {
  id?: unknown
  version?: unknown
}): AvailableTemplate {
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
