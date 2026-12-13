import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

const initialPitch = 0.135
const minPitch = -0.11
const maxPitch = 0.39
const minZoom = 0.67
const maxZoom = 1.65
const tau = Math.PI * 2
const clamp = MathUtils.clamp

export type OrbitTarget = `photo:${string}` | 'gift' | 'top' | 'branch' | 'dust'
interface OrbitSelection {
  takeOver?(): void
  pick(x: number, y: number): OrbitTarget | undefined
  open(id: OrbitTarget, x: number, y: number): void
  trail?(x: number, y: number): void
  leave?(): void
}

export function createOrbit(
  surface: HTMLElement,
  invalidate: () => void,
  selection: OrbitSelection,
  fit?: (pitch: number) => { distance: number; focus: number },
) {
  const listeners = new AbortController()
  const pointers = new Map<number, { x: number; y: number }>()
  const focus = new Vector3(0, 2.73, 0)
  let yaw = 0.14
  let pitch = initialPitch
  let zoom = 1
  let zoomTarget = 1
  let autoSpeed = 0
  let yawVelocity = 0
  let pitchVelocity = 0
  let idle = 1
  let previousMove = 0
  let resetting = false
  let held = false
  let gesture:
    | {
        x: number
        y: number
        id?: OrbitTarget
        moved: boolean
        multi?: boolean
      }
    | undefined

  function stopMotion() {
    resetting = false
    zoomTarget = zoom
    yawVelocity = pitchVelocity = autoSpeed = idle = 0
  }

  function zoomBy(factor: number) {
    selection.takeOver?.()
    resetting = false
    zoomTarget = clamp(zoomTarget * factor, minZoom, maxZoom)
    invalidate()
  }

  function pointerDown(event: PointerEvent) {
    if (held || event.button !== 0 || pointers.size >= 2) return
    if (!pointers.size) {
      gesture = {
        x: event.clientX,
        y: event.clientY,
        id:
          Math.abs(yawVelocity) + Math.abs(pitchVelocity) < 0.16
            ? selection.pick(event.clientX, event.clientY)
            : undefined,
        moved: false,
      }
    } else if (gesture) {
      gesture.moved = gesture.multi = true
      selection.leave?.()
    }
    resetting = false
    surface.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    yawVelocity = 0
    pitchVelocity = 0
    autoSpeed = 0
    idle = 0
    previousMove = event.timeStamp
  }

  function pointerMove(event: PointerEvent) {
    const previous = pointers.get(event.pointerId)
    if (
      !held &&
      ((!pointers.size && event.pointerType === 'mouse') ||
        (previous && pointers.size === 1 && gesture && !gesture.multi))
    )
      selection.trail?.(event.clientX, event.clientY)
    if (!previous || !gesture) return
    const distance = Math.hypot(
      event.clientX - gesture.x,
      event.clientY - gesture.y,
    )
    if (!gesture.moved && distance < 7) return
    gesture.moved = true
    selection.takeOver?.()
    surface.classList.add('is-dragging')
    const next = { x: event.clientX, y: event.clientY }
    if (pointers.size === 2) {
      for (const [id, other] of pointers) {
        if (id === event.pointerId) continue
        const before = Math.hypot(previous.x - other.x, previous.y - other.y)
        const after = Math.hypot(next.x - other.x, next.y - other.y)
        if (before > 8 && after > 8) zoomBy(before / after)
      }
    } else {
      const dt = clamp((event.timeStamp - previousMove) / 1000, 0.012, 0.08)
      const dx = (previous.x - next.x) * 0.0075
      const dy = (previous.y - next.y) * 0.0045
      yaw += dx
      pitch = clamp(pitch + dy, minPitch, maxPitch)
      yawVelocity = MathUtils.lerp(yawVelocity, clamp(dx / dt, -5, 5), 0.65)
      pitchVelocity = MathUtils.lerp(pitchVelocity, clamp(dy / dt, -2, 2), 0.65)
    }
    pointers.set(event.pointerId, next)
    previousMove = event.timeStamp
    invalidate()
  }

  function pointerEnd(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return
    selection.leave?.()
    if (event.type !== 'pointerup' || event.timeStamp - previousMove > 85) {
      yawVelocity = 0
      pitchVelocity = 0
    }
    if (event.type !== 'pointerup' && gesture) gesture.moved = true
    if (!pointers.size) {
      surface.classList.remove('is-dragging')
      const tap = gesture
      gesture = undefined
      if (
        event.type === 'pointerup' &&
        tap?.id &&
        !tap.moved &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 7 &&
        tap.id === selection.pick(event.clientX, event.clientY)
      )
        selection.open(tap.id, event.clientX, event.clientY)
    }
    invalidate()
  }

  const { signal } = listeners
  surface.addEventListener('pointerleave', () => selection.leave?.(), {
    signal,
  })
  surface.addEventListener('pointerdown', pointerDown, { signal })
  surface.addEventListener('pointermove', pointerMove, { signal })
  surface.addEventListener('pointerup', pointerEnd, { signal })
  surface.addEventListener('pointercancel', pointerEnd, { signal })
  surface.addEventListener('lostpointercapture', pointerEnd, { signal })
  surface.addEventListener(
    'wheel',
    (event) => {
      if (held) return
      if (gesture) gesture.moved = true
      event.preventDefault()
      const units =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? surface.clientHeight
            : 1
      zoomBy(Math.exp(clamp(event.deltaY * units, -180, 180) * 0.0017))
    },
    { signal, passive: false },
  )
  surface.addEventListener(
    'keydown',
    (event) => {
      if (held) return
      switch (event.key) {
        case 'ArrowLeft':
          yaw -= 0.18
          break
        case 'ArrowRight':
          yaw += 0.18
          break
        case 'ArrowUp':
          pitch = clamp(pitch + 0.08, minPitch, maxPitch)
          break
        case 'ArrowDown':
          pitch = clamp(pitch - 0.08, minPitch, maxPitch)
          break
        case '+':
        case '=':
          zoomBy(0.9)
          break
        case '-':
          zoomBy(1.1)
          break
        default:
          return
      }
      selection.takeOver?.()
      event.preventDefault()
      resetting = false
      idle = 0
      autoSpeed = 0
      invalidate()
    },
    { signal },
  )

  return {
    cancel() {
      const was = held
      this.hold(true)
      held = was
      selection.leave?.()
    },
    snapshot() {
      return { yaw, pitch, zoom }
    },
    restore(view: { yaw: number; pitch: number; zoom: number }) {
      yaw = view.yaw
      pitch = view.pitch
      zoom = zoomTarget = view.zoom
      stopMotion()
    },
    update(
      camera: PerspectiveCamera,
      dt: number,
      auto: number,
      motion: boolean,
      directedDistance?: number,
    ) {
      if (directedDistance !== undefined) zoom = zoomTarget = directedDistance
      if (resetting) {
        const yawTarget = 0.14 + Math.round((yaw - 0.14) / tau) * tau
        yaw = motion ? MathUtils.damp(yaw, yawTarget, 8, dt) : yawTarget
        pitch = motion
          ? MathUtils.damp(pitch, initialPitch, 8, dt)
          : initialPitch
        if (
          Math.abs(yaw - yawTarget) + Math.abs(pitch - initialPitch) <
          0.002
        ) {
          yaw = 0.14
          pitch = initialPitch
          resetting = false
        }
      } else if (!held && !pointers.size && motion) {
        idle += dt
        yaw += yawVelocity * dt
        pitch = clamp(pitch + pitchVelocity * dt, minPitch, maxPitch)
        yawVelocity = MathUtils.damp(yawVelocity, 0, 5.8, dt)
        pitchVelocity = MathUtils.damp(pitchVelocity, 0, 7.3, dt)
        autoSpeed =
          auto === 0
            ? 0
            : MathUtils.damp(autoSpeed, idle > 0.7 ? auto : 0, 3.1, dt)
        yaw += autoSpeed * dt
      } else if (!held && !pointers.size && !motion) {
        // Reduced-motion users can still explicitly enable automatic rotation.
        yaw += auto * dt
      }
      zoom = motion ? MathUtils.damp(zoom, zoomTarget, 13, dt) : zoomTarget
      const framing = fit?.(pitch)
      focus.y = framing?.focus ?? 2.73
      const distance =
        (framing?.distance ?? Math.max(11.8, 7.25 / camera.aspect)) * zoom
      camera.position.set(
        0,
        focus.y + Math.sin(pitch) * distance,
        Math.cos(pitch) * distance,
      )
      camera.lookAt(focus)
      return -yaw
    },
    hold(value: boolean) {
      held = value
      stopMotion()
      if (value) {
        const captured = [...pointers.keys()]
        pointers.clear()
        gesture = undefined
        for (const id of captured) {
          if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
        }
        surface.classList.remove('is-dragging')
      }
      invalidate()
    },
    interacting() {
      return pointers.size > 0
    },
    reset() {
      if (held) return
      selection.takeOver?.()
      resetting = true
      zoomTarget = 1
      yawVelocity = 0
      pitchVelocity = 0
      autoSpeed = 0
      idle = 0
      invalidate()
    },
    dispose() {
      listeners.abort()
      for (const id of pointers.keys()) {
        if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
      }
      pointers.clear()
      surface.classList.remove('is-dragging')
    },
  }
}
