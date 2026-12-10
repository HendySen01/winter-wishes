import { PerspectiveCamera, Texture, TextureLoader, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { samplePhotos } from '../memories/model'
import { canopyRadius } from './treeGeometry'
import { createPhotoAnchors, layoutPhotos } from './photos'

function samples(count: number) {
  return Array.from({ length: count }, (_, order) => ({
    ...samplePhotos[order % samplePhotos.length],
    order,
    id: String(order),
  }))
}

describe('tree photo mounts', () => {
  it.each([0, 1, 3, 6, 12, 20])(
    'stably places %i photos outside the canopy',
    (count) => {
      const photos = samples(count)
      const layout = layoutPhotos(photos)
      expect(layout).toEqual(layoutPhotos([...photos].reverse()))
      expect(layout).toHaveLength(count)
      for (const { position } of layout) {
        expect(Math.hypot(position.x, position.z)).toBeGreaterThan(
          canopyRadius(position.y),
        )
        expect(position.y).toBeLessThan(3.74)
      }
      if (count >= 6)
        expect(
          new Set(
            layout.map(({ angle }) =>
              Math.floor(
                (((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) /
                  (Math.PI / 2),
              ),
            ),
          ).size,
        ).toBe(4)
    },
  )

  it('uses front depth, formation, and one texture per retained photo', () => {
    const load = vi
      .spyOn(TextureLoader.prototype, 'load')
      .mockImplementation((_src, onLoad) => {
        const texture = new Texture<HTMLImageElement>()
        onLoad?.(texture)
        return texture
      })
    try {
      const photo = samples(1)[0]
      const mounts = createPhotoAnchors(layoutPhotos, () => {})
      mounts.update([photo])
      mounts.update([photo])
      expect(load).toHaveBeenCalledOnce()
      const mesh = mounts.group.children[0]
      const camera = new PerspectiveCamera(38, 1, 0.1, 30)
      const position = layoutPhotos([photo])[0].position
      camera.position.copy(position).add(new Vector3(0, 0, 8))
      camera.lookAt(position)
      camera.updateMatrixWorld()
      expect(mounts.pick(camera, 0, 0, [])).toBeUndefined()
      mounts.animate(5.4)
      mounts.group.updateMatrixWorld()
      expect(mounts.pick(camera, 0, 0, [])).toBe(photo.id)
      mounts.hide(photo.id)
      mounts.animate(5.4)
      expect(mounts.pick(camera, 0, 0, [])).toBeUndefined()
      camera.position.copy(position).add(new Vector3(0, 0, -8))
      camera.lookAt(position)
      camera.updateMatrixWorld()
      mounts.hide(undefined)
      mounts.animate(5.4)
      expect(mounts.pick(camera, 0, 0, [])).toBeUndefined()
      const dispose = vi.spyOn(load.mock.results[0].value as Texture, 'dispose')
      mounts.update([])
      expect(mesh.parent).toBeNull()
      expect(dispose).toHaveBeenCalledOnce()
      mounts.dispose()
    } finally {
      load.mockRestore()
    }
  })
})
