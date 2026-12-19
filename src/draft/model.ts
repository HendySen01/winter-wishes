import { defaultMusic, normalizeMusic } from '../music/model.js'
import type { MusicSettings } from '../music/model.js'
import { photoLimit, samplePhotos } from '../memories/model.js'
import type { Photo } from '../memories/model.js'
import {
  availableTemplate,
  normalizeArt,
  resolveTemplate,
} from '../art/templates.js'
import type { ArtSettings, TemplateId } from '../art/templates.js'

export const draftVersion = 1

export const themes = {
  rose: {
    treePrimary: '#ffdfb7',
    treeSecondary: '#f1b1bc',
    ribbonColor: '#ffa58c',
    star: '#ffc078',
    ornament: '#e5a5a7',
    snow: '#fff5e7',
    dust: '#e2a875',
    ambient: '#140c13',
  },
  champagne: {
    treePrimary: '#fbdb90',
    treeSecondary: '#fff3d3',
    ribbonColor: '#ffd279',
    star: '#ffdc88',
    ornament: '#eac179',
    snow: '#fff2d6',
    dust: '#e8ba70',
    ambient: '#191007',
  },
  frost: {
    treePrimary: '#94ccff',
    treeSecondary: '#dceeff',
    ribbonColor: '#79caff',
    star: '#e6edff',
    ornament: '#8abdde',
    snow: '#d6efff',
    dust: '#969dda',
    ambient: '#0a1221',
  },
  violet: {
    treePrimary: '#baa0f8',
    treeSecondary: '#eedcff',
    ribbonColor: '#c68bf9',
    star: '#ffcf93',
    ornament: '#b088db',
    snow: '#e9ddff',
    dust: '#b794db',
    ambient: '#140b23',
  },
} as const

export type ThemeId = keyof typeof themes

export const ranges = {
  treeScale: [0.82, 1.18, 0.01, 1],
  treeBrightness: [0.45, 1.55, 0.05, 1],
  treeDensity: [0.3, 1, 0.05, 1],
  ribbonBrightness: [0.25, 1.5, 0.05, 1],
  ribbonWidth: [0.55, 1.65, 0.05, 1],
  snowDensity: [0.15, 1, 0.05, 1],
  snowSize: [0.6, 1.55, 0.05, 1],
  snowSpeed: [0.35, 1.8, 0.05, 1],
  snowOpacity: [0.2, 1.4, 0.05, 1],
  dustBrightness: [0.25, 1.6, 0.05, 1],
  rotationSpeed: [0, 0.65, 0.01, 0.22],
  photoScale: [0.75, 1.18, 0.01, 1],
  memoryScale: [0.85, 1.15, 0.01, 1],
} as const

export type RangeKey = keyof typeof ranges
export type SceneNumber = Exclude<RangeKey, 'photoScale' | 'memoryScale'>
export type SceneFlag = 'ribbonVisible' | 'snowVisible' | 'dustVisible'
export type SceneColor = 'treePrimary' | 'treeSecondary' | 'ribbonColor'
export type SceneSettings = { theme: ThemeId } & Record<SceneNumber, number> &
  Record<SceneFlag, boolean> &
  Record<SceneColor, string>

export const cardLimits = {
  title: 64,
  subtitle: 120,
  recipient: 48,
  signature: 48,
  message: 800,
} as const
export const memoryLimits = { title: 60, caption: 200 } as const
export type CardField = keyof typeof cardLimits
export type CardSettings = Record<CardField, string>
export const defaultCard: Readonly<CardSettings> = {
  title: '',
  subtitle: '',
  recipient: '',
  signature: '',
  message: '',
}

export interface MemoryDraft {
  id: string
  asset: { kind: 'sample' | 'session' | 'stored'; key: string }
  mountOrder: number
  title: string
  caption: string
  date: string
  scale: number
}

export const toppers = [
  'auto',
  'open-star',
  'heart',
  'snowflake',
  'none',
] as const
export type TopperId = Exclude<(typeof toppers)[number], 'auto'>
export const poemLimit = 320
export function normalizePoem(value: unknown) {
  return plain(value, poemLimit)
}

export function currentVerse(text: string, revealed: number) {
  const sentences = text.split('\n').filter((line) => line.trim())
  return sentences[Math.min(revealed, sentences.length) - 1] ?? ''
}

export function normalizeMagic(input: unknown) {
  const raw = object(input)
  return {
    trail: raw.trail === true,
    gift: raw.gift === true,
    ornaments: raw.ornaments === true,
    title: plain(raw.title, 40),
    blessing: plain(raw.blessing, 320),
  }
}
export type MagicSettings = ReturnType<typeof normalizeMagic>
export function normalizeShow(input: unknown) {
  const raw = object(input)
  return {
    magic: normalizeMagic(raw.magic),
    director: raw.director === true,
    narrative: raw.narrative === true,
    poetry: raw.poetry === true,
    poem: normalizePoem(raw.poem),
    topper: toppers.find((id) => id === raw.topper) ?? 'auto',
  }
}
export type ShowSettings = ReturnType<typeof normalizeShow>
export function selectedTopper(draft: WishDraft): TopperId {
  return draft.show.topper === 'auto'
    ? resolveTemplate(draft.art).topper
    : draft.show.topper
}

export interface WishDraft {
  show: ShowSettings
  version: typeof draftVersion
  card: CardSettings
  scene: SceneSettings
  art: ArtSettings
  music: MusicSettings
  opening: { motion: boolean }
  memories: { scale: number; items: readonly MemoryDraft[] }
}

export function defaultScene(
  theme?: ThemeId,
  art?: ArtSettings,
): SceneSettings {
  const template = resolveTemplate(art ?? {})
  const defaults = template.defaults
  theme ??= defaults.theme
  const { treePrimary, treeSecondary, ribbonColor } =
    theme === defaults.theme && template.palette
      ? template.palette
      : themes[theme]
  return {
    ...defaults,
    theme,
    treePrimary,
    treeSecondary,
    ribbonColor,
  }
}

export function setTheme(
  scene: SceneSettings,
  theme: ThemeId,
  art?: ArtSettings,
): SceneSettings {
  const { treePrimary, treeSecondary, ribbonColor } = defaultScene(theme, art)
  return { ...scene, theme, treePrimary, treeSecondary, ribbonColor }
}

export function memoryFromPhoto(
  photo: Photo,
  mountOrder = photo.order,
): MemoryDraft {
  return {
    id: photo.id,
    asset: {
      kind: photo.source === 'sample' ? 'sample' : 'session',
      key: photo.id,
    },
    mountOrder,
    title: '',
    caption: '',
    date: '',
    scale: 1,
  }
}

export function defaultDraft(): WishDraft {
  return {
    version: draftVersion,
    show: normalizeShow({}),
    card: { ...defaultCard },
    scene: defaultScene(),
    art: normalizeArt({}),
    music: defaultMusic(),
    opening: { motion: true },
    memories: {
      scale: 1,
      items: samplePhotos.map((photo) => memoryFromPhoto(photo)),
    },
  }
}

const colors = ['treePrimary', 'treeSecondary', 'ribbonColor'] as const
const flags = ['ribbonVisible', 'snowVisible', 'dustVisible'] as const
const sceneNumbers = (Object.keys(ranges) as RangeKey[]).filter(
  (key): key is SceneNumber => key !== 'photoScale' && key !== 'memoryScale',
)

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {}
}

export function constrainRange(key: RangeKey, value: unknown) {
  const [min, max, , fallback] = ranges[key]
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback
}

export function normalizeScene(
  input: unknown,
  art?: ArtSettings,
): SceneSettings {
  const raw = object(input)
  const theme =
    typeof raw.theme === 'string' && Object.hasOwn(themes, raw.theme)
      ? (raw.theme as ThemeId)
      : undefined
  const result = defaultScene(theme, art)
  for (const key of sceneNumbers) {
    const value = raw[key]
    if (typeof value === 'number' && Number.isFinite(value))
      result[key] = constrainRange(key, value)
  }
  for (const key of flags) {
    const value = raw[key]
    if (typeof value === 'boolean') result[key] = value
  }
  for (const key of colors) {
    const value = raw[key]
    if (typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value))
      result[key] = value.toLowerCase()
  }
  return result
}

export function selectTemplate(
  draft: WishDraft,
  id: TemplateId,
  policy: 'preserve' | 'defaults' = 'preserve',
): WishDraft {
  const template = availableTemplate(id)
  if (!template) return draft
  const art = normalizeArt({
    id,
    version: template.version,
    composition: draft.art.composition,
  })
  const scene = defaultScene(undefined, art)
  if (policy === 'preserve') {
    const prior = defaultScene(undefined, draft.art)
    const overrides = Object.fromEntries(
      Object.entries(draft.scene).filter(
        ([key, value]) =>
          value !== prior[key as keyof SceneSettings] ||
          (draft.scene.theme !== prior.theme &&
            colors.includes(key as SceneColor)),
      ),
    )
    return {
      ...draft,
      art,
      scene: normalizeScene({ ...scene, ...overrides }, art),
    }
  }
  return { ...draft, art, scene, show: { ...draft.show, topper: 'auto' } }
}

function plain(value: unknown, limit: number) {
  return typeof value === 'string'
    ? Array.from(value.replace(/\r\n?/g, '\n')).slice(0, limit).join('')
    : ''
}

export function cardText(value: string, fallback: string) {
  return value.trim() ? value : fallback
}

function validDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return ''
  const time = new Date(value)
  return Number.isFinite(time.getTime()) &&
    time.toISOString().slice(0, 10) === value
    ? value
    : ''
}

export function normalizeMemory(input: MemoryDraft): MemoryDraft {
  return {
    ...input,
    title: plain(input.title, memoryLimits.title),
    caption: plain(input.caption, memoryLimits.caption),
    date: validDate(input.date),
    scale: constrainRange('memoryScale', input.scale),
  }
}

const identifier = /^[a-z\d][a-z\d_-]{0,95}$/i

// Unknown versions leave a usable default. Resolvers supply media only for known references.
export function normalizeDraft(input: unknown): WishDraft {
  const source = object(input)
  const result = defaultDraft()
  if (source.version !== draftVersion) return result
  result.show = normalizeShow(source.show)
  result.art = normalizeArt(object(source.art))
  result.scene = normalizeScene(source.scene, result.art)
  result.music = normalizeMusic(source.music)
  const opening = object(source.opening)
  if (typeof opening.motion === 'boolean')
    result.opening.motion = opening.motion
  const card = object(source.card)
  for (const key of Object.keys(cardLimits) as CardField[])
    result.card[key] = plain(card[key], cardLimits[key])
  const memories = object(source.memories)
  result.memories.scale = constrainRange('photoScale', memories.scale)
  if (!Array.isArray(memories.items)) return result

  const seen = new Set<string>()
  const items: MemoryDraft[] = []
  for (const value of memories.items) {
    const item = object(value)
    const asset = object(item.asset)
    const { id, mountOrder } = item
    const { key, kind } = asset
    if (
      typeof id !== 'string' ||
      !identifier.test(id) ||
      seen.has(id) ||
      typeof key !== 'string' ||
      !identifier.test(key) ||
      (kind !== 'sample' && kind !== 'session' && kind !== 'stored')
    )
      continue
    seen.add(id)
    items.push(
      normalizeMemory({
        id,
        asset: { kind, key },
        mountOrder:
          typeof mountOrder === 'number' &&
          Number.isSafeInteger(mountOrder) &&
          mountOrder >= 0 &&
          mountOrder <= 100000
            ? mountOrder
            : items.length,
        title: plain(item.title, memoryLimits.title),
        caption: plain(item.caption, memoryLimits.caption),
        date: validDate(item.date),
        scale: constrainRange('memoryScale', item.scale),
      }),
    )
    if (items.length === photoLimit) break
  }
  result.memories.items = items
  return result
}

export function moveMemory(
  items: readonly MemoryDraft[],
  id: string,
  direction: -1 | 1,
) {
  const index = items.findIndex((item) => item.id === id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= items.length) return items
  const next = [...items]
  const moved = next[index]
  next[index] = next[target]
  next[target] = moved
  return next
}

export function resolveMemories(
  memories: WishDraft['memories'],
  resolveAsset: (asset: MemoryDraft['asset']) => Photo | undefined,
): Photo[] {
  return memories.items.flatMap((item, order) => {
    const asset = resolveAsset(item.asset)
    if (!asset) return []
    return [
      {
        ...asset,
        id: item.id,
        order,
        mountOrder: item.mountOrder,
        labelKey: item.title.trim() ? undefined : asset.labelKey,
        title: item.title,
        caption: item.caption,
        date: item.date,
        displayScale: item.scale * memories.scale,
      },
    ]
  })
}

export function setCardField(
  card: CardSettings,
  key: CardField,
  value: string,
): CardSettings {
  return { ...card, [key]: plain(value, cardLimits[key]) }
}
