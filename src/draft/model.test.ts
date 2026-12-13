import { describe, expect, it } from 'vitest'
import {
  cardText,
  currentVerse,
  normalizePoem,
  normalizeShow,
  defaultCard,
  defaultDraft,
  defaultScene,
  moveMemory,
  normalizeDraft,
  normalizeScene,
  resolveMemories,
  setCardField,
  setTheme,
  themes,
} from './model'
import { samplePhotos } from '../memories/model'
import { layoutPhotos } from '../scene/photos'

describe('versioned wish draft', () => {
  it('round trips defaults and falls back on incompatible input', () => {
    const draft = defaultDraft()
    expect(draft.version).toBe(1)
    expect(normalizeDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft)
    expect(normalizeDraft({ version: 99 })).toEqual(defaultDraft())
    expect(normalizeDraft(null)).toEqual(defaultDraft())
    expect(JSON.stringify(draft)).not.toMatch(/blob:|\.webp|data:/)
  })

  it('validates theme IDs, finite controls, colors and particle budgets', () => {
    const scene = normalizeScene({
      theme: 'frost',
      treeScale: Infinity,
      treeBrightness: NaN,
      treeDensity: 99,
      snowDensity: -100,
      rotationSpeed: 0,
      treePrimary: '#invalid',
      snowVisible: false,
      dustVisible: 'true',
      ribbonWidth: 4,
      ribbonColor: '#AAFF11',
    })
    expect(scene).toMatchObject({
      theme: 'frost',
      treeScale: 1,
      treeBrightness: 1,
      treeDensity: 1,
      snowDensity: 0.15,
      rotationSpeed: 0,
      treePrimary: themes.frost.treePrimary,
      snowVisible: false,
      dustVisible: true,
      ribbonWidth: 1.65,
      ribbonColor: '#aaff11',
    })
    expect(normalizeScene({ theme: '__proto__' }).theme).toBe('rose')
  })

  it('sets coordinated themes and resets only the requested module', () => {
    const draft = defaultDraft()
    draft.scene = setTheme(
      { ...draft.scene, treeScale: 1.17, snowVisible: false },
      'violet',
    )
    expect(draft.scene).toMatchObject({
      theme: 'violet',
      ...Object.fromEntries(
        ['treePrimary', 'treeSecondary', 'ribbonColor'].map((key) => [
          key,
          themes.violet[key as keyof typeof themes.violet],
        ]),
      ),
      treeScale: 1.17,
      snowVisible: false,
    })
    draft.scene = defaultScene()
    expect(draft.scene).toEqual(defaultDraft().scene)
    expect(draft.memories.items).toHaveLength(6)
  })

  it('preserves authored plain text and keeps language defaults unresolved', () => {
    expect(cardText('   ', '圣诞心愿')).toBe('圣诞心愿')
    expect(cardText(defaultCard.title, 'Christmas Wishes')).toBe(
      'Christmas Wishes',
    )
    const input = '<em>喜悦</em>\r\nSnow'
    const card = setCardField(defaultCard, 'message', input)
    expect(cardText(card.message, '愿望')).toBe('<em>喜悦</em>\nSnow')
    expect(
      setCardField(defaultCard, 'title', '字'.repeat(400)).title,
    ).toHaveLength(64)
  })

  it('bounds metadata and discards invalid, duplicate and inline resources', () => {
    const draft = defaultDraft()
    const entry = draft.memories.items[0]
    const input = {
      ...draft,
      memories: {
        scale: 9,
        items: [
          {
            ...entry,
            scale: 99,
            date: '2026-02-30',
            caption: '祝福'.repeat(200),
          },
          entry,
          {
            ...entry,
            id: 'wrong',
            asset: { kind: 'session', key: 'blob:private-image' },
          },
          ...Array.from({ length: 24 }, (_, n) => ({
            ...entry,
            id: 'id-' + n,
          })),
        ],
      },
    }
    const normalized = normalizeDraft(input)
    expect(normalized.memories.items).toHaveLength(20)
    expect(normalized.memories.items[0]).toMatchObject({
      scale: 1.15,
      date: '',
    })
    expect(normalized.memories.items[0].caption).toHaveLength(200)
    expect(normalized.memories.scale).toBe(1.18)
    expect(normalized.memories.items.some(({ id }) => id === 'wrong')).toBe(
      false,
    )
  })

  it('changes album order and metadata without moving scene mounts or requiring new assets', () => {
    const { memories } = defaultDraft()
    const resolve = (asset: { key: string }) =>
      samplePhotos.find(({ id }) => id === asset.key)
    const original = resolveMemories(memories, resolve)
    const moved = moveMemory(memories.items, memories.items[1].id, -1)
    const edited = [
      { ...moved[0], caption: 'My caption', title: '冬日', date: '2026-12-09' },
      ...moved.slice(1),
    ]
    const next = resolveMemories({ ...memories, items: edited }, resolve)
    expect(next[0]).toMatchObject({
      id: original[1].id,
      asset: original[1].asset,
      mountOrder: 1,
      order: 0,
      title: '冬日',
      caption: 'My caption',
      date: '2026-12-09',
    })
    expect(next[0].labelKey).toBeUndefined()
    expect(layoutPhotos(next)).toEqual(layoutPhotos(original))
    expect(moveMemory(moved, moved[0].id, -1)).toBe(moved)
    expect(resolveMemories(memories, () => undefined)).toEqual([])
  })
})

describe('poetry and narrative text', () => {
  it.each(['a', '冬', '🎄', 'a❄️🌠雪', '👩‍💻'])(
    'shares the draft code point limit for %s',
    (chunk) => {
      const text = chunk.repeat(321)
      const result = normalizePoem(text)
      expect(Array.from(result)).toHaveLength(320)
      expect(result).toBe(Array.from(text).slice(0, 320).join(''))
      expect(normalizeShow({ poem: text }).poem).toBe(result)
    },
  )
  it('keeps the final surrogate pair whole and counts joined emoji by code point', () => {
    expect(normalizePoem('雪'.repeat(319) + '🎄x')).toBe(
      '雪'.repeat(319) + '🎄',
    )
    expect(normalizePoem('a'.repeat(317) + '👩‍💻x')).toBe('a'.repeat(317) + '👩‍💻')
    expect(normalizePoem('<script>\r\n&')).toBe('<script>\n&')
  })
  it('gives each sentence the same box regardless of the preceding wrap', () => {
    const rows = ['初雪', 'winter '.repeat(20), '愿你安好']
    const text = rows.join('\n')
    expect([1, 2, 3].map((n) => currentVerse(text, n))).toEqual(rows)
    expect(currentVerse('雪\n\n光', 3)).toBe('光')
    expect(currentVerse(' ', 1)).toBe('')
  })
})
