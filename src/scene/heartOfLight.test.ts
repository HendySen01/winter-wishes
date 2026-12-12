import { PerspectiveCamera, Points } from 'three'
import { describe, it, expect, vi } from 'vitest'
import {
  heartOfLight,
  resolveTemplate,
  normalizeArt,
  stardust,
} from '../art/templates'
import {
  defaultDraft,
  defaultScene,
  normalizeDraft,
  selectTemplate,
  setTheme,
} from '../draft/model'
import { samplePhotos } from '../memories/model'
import { heartProfiles } from './config'
import { formationAt } from './formation'
import { fanRadius, heartCenter } from './heartGeometry'
import { createHeartOfLight } from './heartOfLight'

const art = normalizeArt({ id: 'heart-of-light', version: 1 })
const initial = defaultScene(undefined, art)
const create = () =>
  createHeartOfLight(heartProfiles.lite, initial, heartOfLight.topper)
describe('Heart of Light v1', () => {
  it('resolves defaults, illustration, and correct topper across migrations', () => {
    expect(art.composition).toBe('cinema')
    expect(resolveTemplate(art)).toBe(heartOfLight)
    expect(normalizeDraft({ version: 1, art }).scene).toEqual(initial)
    expect(initial).toMatchObject(heartOfLight.palette)
    expect(resolveTemplate({ ...art, version: 99 })).toBe(stardust)
    expect(heartOfLight.fallback).toBe('heart-illustration')
    expect(heartOfLight.timeline.opening).toBe('box')
  })
  it('switches only inherited defaults and preserves content and authored fields', () => {
    const draft = defaultDraft()
    draft.scene.ribbonColor = '#4082ae'
    draft.scene.treeDensity = 0.6
    draft.art.composition = 'immersive'
    draft.memories.items = [...draft.memories.items].reverse()
    draft.card.title = 'December'
    const heart = selectTemplate(draft, art.id)
    expect(heart.scene).toEqual({
      ...initial,
      ribbonColor: '#4082ae',
      treeDensity: 0.6,
    })
    expect(heart.art.composition).toBe('immersive')
    for (const field of ['card', 'memories', 'music', 'opening'] as const)
      expect(heart[field]).toBe(draft[field])
    expect(resolveTemplate(heart.art).topper).toBe('heart')
    const back = selectTemplate(heart, 'stardust')
    expect(resolveTemplate(back.art).topper).toBe('open-star')
    expect(back).toEqual(draft)
    expect(selectTemplate(heart, art.id, 'defaults').scene).toEqual(initial)
    heart.scene = setTheme(heart.scene, 'frost', heart.art)
    expect(selectTemplate(heart, 'stardust').scene.treePrimary).toBe(
      heart.scene.treePrimary,
    )
  })
  it('budgets each layer independently', () => {
    const { ultra, standard, lite } = heartProfiles
    for (const key of Object.keys(lite) as (keyof typeof lite)[]) {
      expect(ultra[key]).toBeGreaterThan(standard[key])
      expect(standard[key]).toBeGreaterThan(lite[key])
      expect(lite[key]).toBeGreaterThan(0)
    }
  })
  it('keeps the volumetric heart readable through full turns in either direction', () => {
    const camera = new PerspectiveCamera()
    for (const profile of Object.values(heartProfiles)) {
      const tree = createHeartOfLight(profile, initial, heartOfLight.topper)
      const heart = tree.root.getObjectByName('heart') as Points
      let previous = 0
      for (let step = 0; step <= 144; step++) {
        const yaw = ((step - 72) * Math.PI) / 36
        tree.update({
          yaw,
          camera,
          time: 0,
          reduced: true,
          dt: 0,
          phases: formationAt(10, heartOfLight.timeline.formation),
        })
        const angle = tree.root.rotation.y + heart.rotation.y
        expect(Math.abs(angle)).toBeLessThan(0.55)
        expect(Math.abs(angle - previous)).toBeLessThan(0.05)
        if (step === 18) expect(Math.abs(angle)).toBeGreaterThan(0.5)
        previous = angle
      }
      tree.dispose()
    }
  })
  it.each([0, 1, 6, 20])(
    'fits %i mounts below the heart and outside the fans',
    (count) => {
      const tree = create()
      const photos = Array.from({ length: count }, (_, order) => ({
        ...samplePhotos[order % 6],
        id: String(order),
        order,
      }))
      const mounts = tree.layoutPhotos(photos)
      expect(mounts).toHaveLength(count)
      expect(mounts).toEqual(tree.layoutPhotos(photos.reverse()))
      for (const { position: p, height } of mounts) {
        expect(Math.hypot(p.x, p.z)).toBeCloseTo(
          fanRadius(p.y - height * 0.34) + 0.14,
        )
        expect(p.y + height / 2).toBeLessThan(heartCenter - 0.43)
      }
      expect(Math.max(...tree.rings.map((r) => r.y))).toBeGreaterThan(
        heartCenter + 0.3,
      )
      tree.dispose()
    },
  )
  it('animates in sequence, skips to a stable heart and releases all six batches', () => {
    const tree = create()
    const camera = new PerspectiveCamera()
    const timeline = heartOfLight.timeline.formation
    const update = (time: number, reduced = false) =>
      tree.update({
        time,
        reduced,
        yaw: 0.4,
        camera,
        dt: 0.016,
        phases: formationAt(time, timeline),
      })
    const visible = () =>
      tree.root.children.filter((o) => o.visible).map((o) => o.name)
    tree.launch?.(0.1, -0.3)
    update(1)
    expect(visible()).toEqual(['trail'])
    update(3)
    expect(visible()).toEqual(['fan', 'trail'])
    update(5)
    expect(visible()).toEqual(['fan'])
    update(6.5)
    expect(visible()).toEqual(['fan', 'ribbon'])
    update(7.5)
    expect(visible()).toContain('heart')
    update(0)
    update(timeline.duration, true)
    expect(visible()).toEqual(['fan', 'ribbon', 'heart'])
    const heart = tree.root.getObjectByName('heart') as Points
    expect(heart.geometry.attributes.position.count).toBe(
      heartProfiles.lite.heart,
    )
    heart.geometry.computeBoundingBox()
    expect(heart.geometry.boundingBox!.max.z).toBeGreaterThan(0.18)
    expect(heart.geometry.boundingBox!.min.z).toBeLessThan(-0.18)
    tree.setSettings({ ...initial, ribbonVisible: false })
    update(12)
    expect(visible()).toEqual(['fan', 'heart'])
    const release = vi.fn()
    for (const o of [...tree.root.children, ...tree.environment.children]) {
      if (o instanceof Points) {
        o.geometry.addEventListener('dispose', release)
        o.material.addEventListener('dispose', release)
      }
    }
    tree.dispose()
    expect(release).toHaveBeenCalledTimes(12)
  })
})
