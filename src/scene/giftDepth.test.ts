import {
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Sprite,
  Vector3,
} from 'three'
import { expect, it, vi } from 'vitest'
import { defaultScene, normalizeMagic } from '../draft/model'
import { crystalProfiles } from './config'
import { createCrystal } from './crystal'
import { createMagic } from './magic'
import { createPhotoAnchors } from './photos'

it('rejects a gift behind a solid crystal and restores picking when the same shard moves behind it', () => {
  // Only texture painting is stubbed. Use the production cut and ray intersection.
  const noop = () => {}
  const context = {
    createRadialGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    bezierCurveTo: noop,
    stroke: noop,
  }
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => context }),
  })
  try {
    const tree = createCrystal(
      crystalProfiles.lite,
      defaultScene(),
      'none',
      'lite',
    )
    const photos = createPhotoAnchors(tree.layoutPhotos, noop)
    const camera = new PerspectiveCamera(38, 1, 0.12, 80)
    const scene = new Scene()
    scene.add(tree.root)
    const magic = createMagic(
      normalizeMagic({ gift: true }),
      'lite',
      'crystal',
      'none',
      tree,
      scene,
      camera,
      photos,
      noop,
    )
    const gift = tree.root.children.find((o) => o instanceof Sprite)!
    const center = gift.position.clone()
    camera.position.copy(center).add(new Vector3(0, 0, 12))
    camera.updateMatrixWorld()
    scene.updateMatrixWorld()
    magic.update(0.016, true, false, 600, 600, 1)
    const ice = tree.blockers()[0] as InstancedMesh
    const shard = new InstancedMesh(ice.geometry, new MeshBasicMaterial(), 1)
    const blockers = tree.blockers()
    blockers.push(shard)
    function at(z: number) {
      shard.setMatrixAt(
        0,
        new Matrix4()
          .makeScale(0.2, 0.4, 0.2)
          .setPosition(center.x, center.y - 0.2, center.z + z),
      )
      shard.computeBoundingSphere()
      return magic.pick(300, 300)
    }
    expect(at(-1)).toBe('gift')
    expect(at(1)).toBeUndefined()
    expect(at(-1)).toBe('gift')
    shard.material.dispose()
    shard.dispose()
    magic.dispose()
    photos.dispose()
    tree.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})
