import { describe, it, expect, vi } from 'vitest'
import { PerspectiveCamera, Scene, Points } from 'three'
import { crossesText } from './textMask'
import { createMagic } from './magic'
import { createPhotoAnchors, layoutPhotos } from './photos'
import { createStardust } from './stardust'
import { qualityProfiles } from './config'
import { defaultScene, normalizeMagic } from '../draft/model'

const lines = [
  { left: 10, right: 90, top: 20, bottom: 40 },
  { left: 40, right: 60, top: 45, bottom: 65 },
]
describe('local text protection', () => {
  it('leaves the margins and gaps between unequal lines interactive', () => {
    expect(crossesText(lines, 10, 20)).toBe(true)
    expect(crossesText(lines, 24, 55)).toBe(false)
    expect(crossesText(lines, 50, 43)).toBe(false)
    expect(crossesText([], 50, 25)).toBe(false)
  })
  it('detects sparse crossings in either direction without masking a near miss', () => {
    expect(crossesText(lines, 95, 30, 5, 30)).toBe(true)
    expect(crossesText(lines, 50, 0, 50, 90)).toBe(true)
    expect(crossesText(lines, 100, 80, 0, 0)).toBe(true)
    expect(crossesText(lines, 0, 0, 100, 80)).toBe(true)
    expect(crossesText(lines, 95, 43, 80, 50)).toBe(false)
  })
  it('blocks dust taps and resets the sampled segment on entry and jumps', () => {
    const scene = new Scene()
    const tree = createStardust(
      qualityProfiles.lite,
      defaultScene(),
      'none',
      'lite',
    )
    const photos = createPhotoAnchors(layoutPhotos, vi.fn())
    const mask = { blocks: crossesText.bind(null, lines), dispose: vi.fn() }
    const magic = createMagic(
      normalizeMagic({ trail: true }),
      'lite',
      'stardust',
      'none',
      tree,
      scene,
      new PerspectiveCamera(),
      photos,
      vi.fn(),
      mask,
    )
    const dust = scene.children[0] as Points
    const update = () => magic.update(0.016, true, false, 120, 100, 1)
    update()
    expect(magic.pick(50, 25)).toBeUndefined()
    expect(magic.pick(5, 25)).toBe('dust')
    magic.move(5, 25)
    magic.move(50, 25)
    magic.move(95, 25)
    update()
    expect(dust.visible).toBe(false)
    magic.move(5, 25)
    update()
    expect(dust.visible).toBe(false)
    magic.move(5, 48)
    update()
    expect(dust.visible).toBe(true)
    magic.dispose()
    expect(mask.dispose).toHaveBeenCalledOnce()
    expect(scene.children).toHaveLength(0)
    photos.dispose()
    tree.dispose()
  })
})
