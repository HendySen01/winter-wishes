import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import {
  canopyRadius,
  ribbonPosition,
  sampleNeedle,
  seededRandom,
} from './treeGeometry'
import { createPhotoAnchors } from './photos'

describe('tree coordinates', () => {
  it('reproduces the same seeded needle positions', () => {
    const first = seededRandom(12)
    const second = seededRandom(12)
    for (let i = 0; i < 20; i++) {
      expect(sampleNeedle(first, new Vector3())).toEqual(
        sampleNeedle(second, new Vector3()),
      )
    }
  })

  it('forms a deep, narrowing canopy with distributed foliage', () => {
    const random = seededRandom(12)
    const point = new Vector3()
    const bands = [0, 0, 0, 0]
    let widest = 0
    let top = 0
    for (let i = 0; i < 5000; i++) {
      sampleNeedle(random, point)
      const radius = Math.hypot(point.x, point.z)
      widest = Math.max(widest, radius)
      if (point.y > 3.6) top = Math.max(top, radius)
      bands[Math.min(3, Math.floor(point.y))]++
      expect(point.y).toBeGreaterThan(0)
    }
    expect(widest).toBeGreaterThan(1.95)
    expect(top).toBeLessThan(widest * 0.6)
    expect(bands.every((count) => count > 100)).toBe(true)
  })

  it('gives the ribbon a continuous path that rises and contracts', () => {
    const base = ribbonPosition(0, new Vector3())
    const tip = ribbonPosition(1, new Vector3())
    expect(tip.y).toBeGreaterThan(base.y + 3.9)
    expect(Math.hypot(tip.x, tip.z)).toBeLessThan(0.14)
    let previous = base
    for (let i = 1; i <= 240; i++) {
      const next = ribbonPosition(i / 240, new Vector3())
      expect(next.distanceTo(previous)).toBeLessThan(0.32)
      previous = next
    }
  })

  it('distributes needles through the volume and around the full canopy', () => {
    const random = seededRandom(3415)
    const point = new Vector3()
    const exteriorBins = Array<number>(12).fill(0)
    let inside = 0
    let lower = 0
    let upper = 0
    for (let i = 0; i < 6000; i++) {
      sampleNeedle(random, point)
      const ratio = Math.hypot(point.x, point.z) / canopyRadius(point.y)
      if (ratio < 0.42) inside++
      if (point.y < 1.45) lower++
      if (point.y > 3.35) upper++
      if (ratio > 0.71 && point.y < 2.5) {
        const sector = Math.floor(
          ((Math.atan2(point.z, point.x) + Math.PI) / (2 * Math.PI)) * 12,
        )
        exteriorBins[Math.min(11, sector)]++
      }
    }
    expect(inside).toBeGreaterThan(600)
    expect(lower).toBeGreaterThan(upper * 2.1)
    expect(exteriorBins.every((count) => count > 40)).toBe(true)
  })

  it('keeps the whole spiral close to the same envelope as the foliage', () => {
    const point = new Vector3()
    for (let i = 0; i <= 100; i++) {
      ribbonPosition(i / 100, point)
      const distance = Math.hypot(point.x, point.z) - canopyRadius(point.y)
      expect(distance).toBeGreaterThan(-0.17)
      expect(distance).toBeLessThan(0.065)
    }
  })

  it('places configured photo anchors in tree-local coordinates', () => {
    expect(createPhotoAnchors().children).toHaveLength(0)
    const group = createPhotoAnchors([
      { id: 'test', position: [1, 2, 3], width: 0.5, height: 0.4 },
    ])
    const anchor = group.getObjectByName('test')
    expect(anchor?.position.toArray()).toEqual([1, 2, 3])
    expect(anchor?.userData).toEqual({ width: 0.5, height: 0.4 })
  })
})
