import {
  InstancedMesh,
  Matrix4,
  PerspectiveCamera,
  Points,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { describe, expect, it, vi } from 'vitest'
import { crystal, normalizeArt, resolveTemplate } from '../art/templates'
import {
  defaultDraft,
  defaultScene,
  normalizeDraft,
  selectTemplate,
} from '../draft/model'
import { samplePhotos } from '../memories/model'
import { crystalProfiles } from './config'
import { createCrystal } from './crystal'
import { flakeY, iceRadius } from './crystalGeometry'
import { formationAt } from './formation'
import { createPhotoAnchors } from './photos'

const art = normalizeArt(crystal)
const initial = defaultScene(undefined, art)
const timeline = crystal.timeline.formation
describe('Crystal v1', () => {
  it('retains the same gift and overrides through all three renderers', () => {
    expect(resolveTemplate(art)).toBe(crystal)
    expect(art.composition).toBe('cinema')
    expect(normalizeDraft({ version: 1, art }).scene).toEqual(initial)
    expect(initial).toMatchObject(crystal.palette)
    const draft = defaultDraft()
    draft.card.title = '冰晶'
    draft.art.composition = 'immersive'
    draft.scene.treeBrightness = 1.2
    draft.scene.ribbonColor = '#ff8721'
    draft.memories.items = [...draft.memories.items].reverse()
    const heart = selectTemplate(draft, 'heart-of-light')
    const ice = selectTemplate(heart, 'crystal')
    expect(ice.scene).toEqual({
      ...initial,
      treeBrightness: 1.2,
      ribbonColor: '#ff8721',
    })
    for (const key of ['card', 'music', 'memories', 'opening'] as const)
      expect(ice[key]).toBe(draft[key])
    expect(selectTemplate(ice, 'stardust')).toEqual(draft)
    expect(selectTemplate(ice, art.id, 'defaults').scene).toEqual(initial)
  })
  it('keeps the same boughs through quality changes and accounts for the snowflake', () => {
    const trees = Object.values(crystalProfiles).map((profile) =>
      createCrystal(profile, initial),
    )
    const meshes = trees.map((tree) => tree.blockers()[0] as InstancedMesh)
    expect(meshes.map((m) => m.count)).toEqual([2460, 1530, 790])
    const common = meshes[2].instanceMatrix.array
    for (const [index, tree] of trees.entries()) {
      const mesh = meshes[index]
      expect(mesh.instanceMatrix.array.slice(0, common.length)).toEqual(common)
      expect(mesh.geometry.attributes.position.count).toBe(60)
      expect(Math.max(...tree.rings.map((r) => r.y))).toBeGreaterThan(
        flakeY + 0.48,
      )
      tree.setSettings({ ...initial, treeDensity: 0.3, ribbonVisible: false })
      expect(mesh.count).toBeGreaterThan(230)
      expect(mesh.count).toBeLessThan(common.length / 16)
      const lights = tree.root.children[1] as Points
      expect(lights.geometry.drawRange.count).toBe(
        Object.values(crystalProfiles)[index].glints + 1,
      )
      tree.dispose()
    }
  })
  it.each([0, 1, 6, 20])(
    'mounts %i photos outside the ice in deterministic order',
    (count) => {
      const tree = createCrystal(crystalProfiles.lite, initial)
      const photos = Array.from({ length: count }, (_, order) => ({
        ...samplePhotos[order % 6],
        order,
        id: String(order),
      }))
      const layout = tree.layoutPhotos(photos)
      expect(layout).toHaveLength(count)
      expect(tree.layoutPhotos(photos.reverse())).toEqual(layout)
      for (const { position: p, height } of layout) {
        expect(Math.hypot(p.x, p.z)).toBeCloseTo(
          iceRadius(p.y - height * 0.34) + 0.14,
        )
        expect(p.y + height / 2).toBeLessThan(flakeY - 0.49)
      }
      tree.dispose()
    },
  )
  it('rejects a photo behind real crystal faces and accepts it in front', () => {
    const load = vi
      .spyOn(TextureLoader.prototype, 'load')
      .mockImplementation(() => new Texture())
    const tree = createCrystal(crystalProfiles.lite, initial)
    const photos = createPhotoAnchors(
      tree.layoutPhotos,
      () => {},
      128,
      timeline.photos,
    )
    try {
      const photo = samplePhotos[0]
      photos.update([photo])
      photos.animate(timeline.duration)
      const card = photos.group.children[0]
      const camera = new PerspectiveCamera(38, 1, 0.1, 40)
      camera.position.copy(card.position).add(new Vector3(0, 0, 8))
      camera.lookAt(card.position)
      camera.updateMatrixWorld()
      photos.group.updateMatrixWorld()
      tree.root.updateMatrixWorld()
      expect(photos.pick(camera, 0, 0, tree.blockers())).toBe(photo.id)
      const ice = tree.blockers()[0] as InstancedMesh
      const m = new Matrix4()
      ice.getMatrixAt(0, m)
      const center = new Vector3(0, 0.5, 0).applyMatrix4(m)
      tree.root.position.copy(card.position).sub(center)
      tree.root.position.z += 1
      tree.root.updateMatrixWorld()
      expect(photos.pick(camera, 0, 0, [])).toBe(photo.id)
      expect(photos.pick(camera, 0, 0, tree.blockers())).toBeUndefined()
    } finally {
      load.mockRestore()
      photos.dispose()
      tree.dispose()
    }
  })
  it('seeks, replays and skips deterministically, then releases all batches and instance attributes', () => {
    const tree = createCrystal(crystalProfiles.standard, initial)
    const camera = new PerspectiveCamera()
    const ice = tree.blockers()[0] as InstancedMesh
    const seek = (time: number) => {
      const phases = formationAt(time, timeline)
      tree.update({ time, dt: 0, yaw: 0, reduced: true, phases, camera })
      expect(
        (ice.material as ShaderMaterial).uniforms.elapsed.value,
      ).toBeCloseTo(Math.min(time, timeline.duration))
      return phases
    }
    expect(timeline.photos[0]).toBeGreaterThan(8.95)
    expect(timeline.pickAt).toBe(timeline.duration)
    expect(seek(6.6)).toMatchObject({ star: 0, ribbon: 0, complete: false })
    expect(seek(9.2).star).toBeGreaterThan(0)
    expect(seek(0).tree).toBe(0)
    expect(seek(30)).toMatchObject({ star: 1, tree: 1, complete: true })
    const release = vi.fn()
    for (const obj of [...tree.root.children, ...tree.environment.children]) {
      if (obj instanceof InstancedMesh || obj instanceof Points) {
        obj.geometry.addEventListener('dispose', release)
        obj.material.addEventListener('dispose', release)
      }
    }
    ice.addEventListener('dispose', release)
    tree.dispose()
    expect(release).toHaveBeenCalledTimes(9)
  })
})
