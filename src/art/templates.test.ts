import { describe, expect, it } from 'vitest'
import { normalizeArt, stardust, templates, usesCinemaSplit } from './templates'
import { defaultDraft, normalizeDraft, selectTemplate } from '../draft/model'
import { qualityPolicies } from '../scene/config'
import { formationAt } from '../scene/formation'

describe('versioned art templates', () => {
  it('offers all three templates and keeps production budgets separate from the draft', () => {
    const available = Object.values(templates).filter(
      (item) => item.status === 'available',
    )
    expect(available.map(({ id }) => id)).toEqual([
      'stardust',
      'heart-of-light',
      'crystal',
    ])
    expect(stardust.defaults.theme).toBe('rose')
    expect(Object.keys(qualityPolicies[stardust.quality])).toEqual([
      'ultra',
      'standard',
      'lite',
    ])
    expect(JSON.stringify(defaultDraft())).not.toContain('quality')
  })

  it('maps old, unknown and unsupported template selections safely to Stardust', () => {
    const { art: known, ...legacy } = defaultDraft()
    const old = { ...legacy, scene: { ...legacy.scene, treeScale: 1.14 } }
    const stable = normalizeDraft(old)
    expect(stable.art).toEqual(known)
    expect(stable.scene.treeScale).toBe(1.14)
    expect(stable.memories).toEqual(legacy.memories)
    expect(
      normalizeArt({ id: 'crystal', version: 2, composition: 'cinema' }),
    ).toEqual({ ...known, composition: 'cinema' })
    expect(
      normalizeArt({ id: 'stardust', version: 55, composition: 'invalid' }),
    ).toEqual(known)
    expect(normalizeArt({ id: '__proto__', version: 1 })).toEqual(known)
    expect(selectTemplate(stable, 'crystal').art.id).toBe('crystal')
  })

  it('preserves authored data and makes resetting template defaults explicit', () => {
    const draft = defaultDraft()
    draft.scene.ribbonColor = '#f835a7'
    draft.art.composition = 'immersive'
    draft.card.title = 'A winter memory'
    const preserved = selectTemplate(draft, 'stardust')
    const reset = selectTemplate(draft, 'stardust', 'defaults')
    expect(preserved.scene.ribbonColor).toBe('#f835a7')
    expect(reset.scene).toEqual(defaultDraft().scene)
    expect(reset.art.composition).toBe('immersive')
    expect(reset.card).toBe(draft.card)
    expect(reset.music).toBe(draft.music)
    expect(reset.memories).toBe(draft.memories)
  })

  it('chooses a split only when the live stage has wide composition space', () => {
    expect(usesCinemaSplit('cinema', 1440, 900)).toBe(true)
    expect(usesCinemaSplit('cinema', 1157 - 320, 998)).toBe(false)
    expect(usesCinemaSplit('cinema', 390, 844)).toBe(false)
    expect(usesCinemaSplit('immersive', 1440, 900)).toBe(false)
  })

  it('keeps the Stardust opening and formation beats in order', () => {
    const { openingMs, formation } = stardust.timeline
    expect(openingMs).toBe(1050)
    expect(formationAt(0.5, formation)).toMatchObject({
      complete: false,
      ribbon: 0,
      ornaments: 0,
      star: 0,
    })
    expect(formationAt(4.3, formation).ornaments).toBeGreaterThan(0)
    expect(formationAt(5, formation).star).toBeGreaterThan(0)
    expect(formationAt(5.4, formation)).toMatchObject({
      tree: 1,
      rotation: 1,
      complete: true,
    })
  })
})
