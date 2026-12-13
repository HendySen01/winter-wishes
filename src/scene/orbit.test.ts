import { PerspectiveCamera } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createOrbit } from './orbit'

class Surface extends EventTarget {
  clientHeight = 900
  classList = { add: vi.fn(), remove: vi.fn() }
  setPointerCapture = vi.fn()
  hasPointerCapture = () => true
  releasePointerCapture = vi.fn()

  pointer(type: string, x: number, y: number, id = 1) {
    this.dispatchEvent(
      Object.assign(new Event(type), {
        clientX: x,
        clientY: y,
        pointerId: id,
        button: 0,
        pointerType: 'touch',
      }),
    )
  }
}

function setup() {
  const surface = new Surface()
  const open = vi.fn()
  const orbit = createOrbit(surface as unknown as HTMLElement, vi.fn(), {
    pick: () => 'front',
    open,
  })
  return { surface, orbit, open }
}

describe('photo and orbit gestures', () => {
  it('hands the current directed distance to a drag without snapping', () => {
    const surface = new Surface()
    const takeOver = vi.fn()
    const orbit = createOrbit(surface as unknown as HTMLElement, vi.fn(), {
      pick: () => undefined,
      open: vi.fn(),
      takeOver,
    })
    const camera = new PerspectiveCamera()
    orbit.update(camera, 0.016, 0, true, 1.22)
    surface.pointer('pointerdown', 20, 20)
    expect(takeOver).not.toHaveBeenCalled()
    surface.pointer('pointermove', 60, 20)
    expect(takeOver).toHaveBeenCalledOnce()
    orbit.update(camera, 0.016, 0, true)
    expect(orbit.snapshot().zoom).toBe(1.22)
    orbit.dispose()
  })
  it('stops automatic rotation at the displayed angle when paused', () => {
    const { orbit } = setup()
    const camera = new PerspectiveCamera()
    const yaw = orbit.update(camera, 1, 0.65, true)
    expect(orbit.update(camera, 0.016, 0, true)).toBe(yaw)
    expect(orbit.update(camera, 1, 0, true)).toBe(yaw)
    orbit.dispose()
  })
  it('opens only for a single tap on the same photo', () => {
    const { surface, orbit, open } = setup()
    surface.pointer('pointerdown', 120, 120)
    surface.pointer('pointermove', 122, 123)
    surface.pointer('pointerup', 122, 123)
    expect(open).toHaveBeenCalledExactlyOnceWith('front')
    surface.pointer('pointerdown', 120, 120)
    surface.pointer('pointermove', 150, 140)
    surface.pointer('pointerup', 120, 120)
    surface.pointer('pointerdown', 120, 120)
    surface.pointer('pointerup', 120, 120)
    expect(open).toHaveBeenCalledOnce()
    surface.pointer('pointerdown', 120, 120)
    surface.pointer('pointerdown', 200, 120, 2)
    surface.pointer('pointermove', 240, 120, 2)
    surface.pointer('pointerup', 240, 120, 2)
    surface.pointer('pointerup', 120, 120)
    expect(open).toHaveBeenCalledOnce()
    orbit.dispose()
  })

  it('preserves yaw, pitch and zoom while held and applies the caller rotation preference afterward', () => {
    const { surface, orbit, open } = setup()
    const camera = new PerspectiveCamera(38, 1.6)
    surface.pointer('pointerdown', 125, 125)
    surface.pointer('pointermove', 155, 158)
    surface.pointer('pointerup', 160, 160)
    const yaw = orbit.update(camera, 0.016, 1, true)
    const cameraPosition = camera.position.clone()
    orbit.hold(true)
    orbit.reset()
    surface.pointer('pointerdown', 100, 100)
    surface.pointer('pointerup', 100, 100)
    expect(orbit.update(camera, 1, 1, true)).toBe(yaw)
    expect(camera.position).toEqual(cameraPosition)
    expect(open).not.toHaveBeenCalled()
    orbit.hold(false)
    expect(orbit.update(camera, 1, 0, true)).toBe(yaw)
    expect(orbit.update(camera, 1, 1, true)).not.toBe(yaw)
    orbit.dispose()
  })
})
