import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { calculateFraming } from './framing'

describe('rotational envelope framing', () => {
  it('projects an off-axis rotational envelope into the right side of Cinema', () => {
    const width = 1440
    const height = 900
    const band = { left: 560, right: 1385, top: 90, bottom: 780 }
    const rings = [
      { y: 0.48, radius: 2.26 },
      { y: 1.1, radius: 2.43 },
      { y: 5.13, radius: 0.3 },
    ]
    const pitch = 0.23
    const scale = 1.18
    const fit = calculateFraming(rings, width, height, band, scale, pitch, 38)
    const camera = new PerspectiveCamera(38, width / height, 0.12, 80)
    camera.setViewOffset(width, height, fit.offsetX, fit.offset, width, height)
    camera.position.set(
      0,
      fit.focus + Math.sin(pitch) * fit.distance,
      Math.cos(pitch) * fit.distance,
    )
    camera.lookAt(0, fit.focus, 0)
    camera.updateMatrixWorld()
    for (const ring of rings) {
      for (let sample = 0; sample < 36; sample++) {
        const angle = (sample * Math.PI) / 18
        const point = new Vector3(
          Math.sin(angle) * ring.radius,
          ring.y,
          Math.cos(angle) * ring.radius,
        )
          .multiplyScalar(scale)
          .project(camera)
        const x = ((point.x + 1) * width) / 2
        const y = ((1 - point.y) * height) / 2
        expect(x).toBeGreaterThan(band.left)
        expect(x).toBeLessThan(band.right)
        expect(y).toBeGreaterThanOrEqual(band.top - 0.0001)
        expect(y).toBeLessThanOrEqual(band.bottom + 0.0001)
      }
    }
  })
  it.each([
    [1157, 998],
    [805, 900],
    [320, 568],
    [390, 844],
    [667, 375],
    [844, 390],
  ])('fits %i by %i at maximum size and across pitches', (width, height) => {
    const band = { top: height * 0.2, bottom: height * 0.78 }
    const rings = [
      { y: 0.48, radius: 2.26 },
      { y: 1.1, radius: 2.43 },
      { y: 3.3, radius: 1.16 },
      { y: 5.13, radius: 0.3 },
    ]
    for (const pitch of [-0.11, 0.135, 0.39]) {
      const scale = 1.18
      const fit = calculateFraming(rings, width, height, band, scale, pitch, 38)
      const camera = new PerspectiveCamera(38, width / height, 0.12, 80)
      camera.setViewOffset(width, height, 0, fit.offset, width, height)
      camera.position.set(
        0,
        fit.focus + Math.sin(pitch) * fit.distance,
        Math.cos(pitch) * fit.distance,
      )
      camera.lookAt(0, fit.focus, 0)
      camera.updateMatrixWorld()
      for (const ring of rings)
        for (let angle = 0; angle < 360; angle += 5) {
          const theta = (angle * Math.PI) / 180
          const point = new Vector3(
            Math.sin(theta) * ring.radius,
            ring.y,
            Math.cos(theta) * ring.radius,
          )
            .multiplyScalar(scale)
            .project(camera)
          const y = ((1 - point.y) * height) / 2
          expect(Math.abs(point.x)).toBeLessThan(1)
          expect(y).toBeGreaterThanOrEqual(band.top - 0.0001)
          expect(y).toBeLessThanOrEqual(band.bottom + 0.0001)
        }
    }
  })
})
