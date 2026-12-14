import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { qualityPolicies, sceneAntialias } from './config'
import { chooseQuality } from './quality'
import type { QualityPreference } from './quality'
import { createStardust } from './stardust'
import { formationAt } from './formation'
import { observeText } from './textMask'
import { createMagic } from './magic'
import type { MagicSettings } from '../draft/model'
import { createOrbit, type OrbitTarget } from './orbit'
import { createPhotoAnchors } from './photos'
import { calculateFraming } from './framing'
import type { SafeBand } from './framing'
import { advanceFormation, createDirector, type Direction } from './director'
import type { SceneSettings, TopperId } from '../draft/model'
import type { Photo } from '../memories/model'

import type { AvailableTemplate } from '../art/templates'

import { createHeartOfLight } from './heartOfLight'
import { createCrystal } from './crystal'

import {
  createStructure,
  type StructureSnapshot,
  type StructureCommand,
  type StructureState,
} from './structure'
import { captureScene } from './capture'

export interface SceneSnapshot {
  structure?: StructureSnapshot
  lifetime?: number
  manual?: boolean
  view?: ReturnType<ReturnType<typeof createOrbit>['snapshot']>
  origin?: [number, number]
  elapsed: number
}
interface SceneOptions {
  rhythm: () => number
  onStructure: (state: StructureState) => void
  heading?: HTMLElement
  magic: MagicSettings
  onSurprise: () => void
  onStill: (target: 'branch' | 'top') => void
  director: boolean
  topper: TopperId
  onDirection: (value: Direction) => void
  template: AvailableTemplate
  quality: QualityPreference
  snapshot?: SceneSnapshot
  reducedMotion: boolean
  autoRotate: boolean
  settings: SceneSettings
  onContextLost: () => void
  onContextRestored: () => void
  onFirstFrame: () => void
  onFailure: (error: unknown) => void
  onFormationChange: (forming: boolean) => void
  photos: readonly Photo[]
  onPhotoOpen: (id: string) => void
}

export function createWinterScene(
  surface: HTMLDivElement,
  options: SceneOptions,
) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: sceneAntialias,
    depth: true,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!context) throw new Error('WebGL 2 is unavailable')
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, context, alpha: true })
  } catch (error) {
    context.getExtension('WEBGL_lose_context')?.loseContext()
    throw error
  }
  const maxTextureSize = Number(context.getParameter(context.MAX_TEXTURE_SIZE))
  const maxBufferEdge = Math.min(
    maxTextureSize,
    Number(context.getParameter(context.MAX_RENDERBUFFER_SIZE)),
  )
  const tier = chooseQuality(options.quality, {
    maxTextureSize,
    highPrecision: Boolean(
      context.getShaderPrecisionFormat(
        context.FRAGMENT_SHADER,
        context.HIGH_FLOAT,
      )?.precision,
    ),
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    pixels: surface.clientWidth * surface.clientHeight,
    threads: navigator.hardwareConcurrency,
    memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  })
  const quality = qualityPolicies[options.template.quality][tier]
  const timeline = options.template.timeline.formation
  const formationDuration = timeline.duration
  let shaderFailed = false
  let checkGpu = true
  renderer.debug.onShaderError = () => {
    shaderFailed = true
  }
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(38, 1, 0.12, 80)
  const tree =
    options.template.renderer === 'crystal'
      ? createCrystal(
          qualityPolicies[options.template.quality][tier],
          options.settings,
          options.topper,
          tier,
        )
      : options.template.renderer === 'heart-of-light'
        ? createHeartOfLight(
            qualityPolicies[options.template.quality][tier],
            options.settings,
            options.topper,
            tier,
          )
        : createStardust(
            qualityPolicies[options.template.quality][tier],
            options.settings,
            options.topper,
            tier,
          )
  let launchPoint = options.snapshot?.origin
  if (launchPoint) tree.launch?.(...launchPoint)
  const photos = createPhotoAnchors(
    tree.layoutPhotos,
    requestFrame,
    Math.min(quality.textureEdge, maxTextureSize),
    timeline.photos,
  )
  photos.update(options.photos)
  tree.root.add(photos.group)
  scene.add(tree.root, tree.environment)

  const listeners = new AbortController()
  const { signal } = listeners
  let frame = 0
  let lastFrame = 0
  let lifetime = options.snapshot?.lifetime ?? 0
  const structure = createStructure(
    options.reducedMotion ? undefined : options.snapshot?.structure,
  )
  let lastState: StructureState | undefined
  function publish() {
    if (lastState === structure.state) return
    lastState = structure.state
    options.onStructure(lastState)
  }
  publish()
  let reduced = options.reducedMotion
  let elapsed = reduced ? formationDuration : (options.snapshot?.elapsed ?? 0)
  let auto = options.autoRotate
  let animatingFormation = elapsed < formationDuration
  let lost = false
  let disposed = false
  let resourcesReleased = false
  let failed = false
  let recovery: ReturnType<typeof setTimeout> | undefined
  let viewing = false
  let sealed = false
  let width = 1
  let height = 1
  let band: SafeBand | undefined
  let cached:
    { pitch: number; view: ReturnType<typeof calculateFraming> } | undefined
  let mouse: { x: number; y: number } | undefined
  const director = createDirector(
    options.template,
    options.director,
    options.snapshot?.manual,
  )
  function buildMagic(value: MagicSettings) {
    return value.gift || value.trail || value.ornaments
      ? createMagic(
          value,
          tier,
          options.template.id,
          options.topper,
          tree,
          scene,
          camera,
          photos,
          options.onSurprise,
          value.trail && options.heading
            ? observeText(options.heading, surface)
            : undefined,
        )
      : undefined
  }
  let magic = buildMagic(options.magic)
  const orbit = createOrbit(
    surface,
    requestFrame,
    {
      takeOver: director.takeOver,
      pick,
      open(target, x, y) {
        if (structure.state !== 'whole') return
        if (target.startsWith('photo:')) options.onPhotoOpen(target.slice(6))
        else if (magic && target === 'gift') magic.trigger('gift')
        else if (target === 'branch' || target === 'top' || target === 'dust') {
          const rect = surface.getBoundingClientRect()
          if (
            magic?.trigger(target, x - rect.left, y - rect.top) &&
            reduced &&
            target !== 'dust'
          )
            options.onStill(target)
        }
      },
      trail(x, y) {
        if (
          !magic ||
          !options.magic.trail ||
          viewing ||
          sealed ||
          lost ||
          document.hidden
        )
          return
        const rect = surface.getBoundingClientRect()
        magic.move(x - rect.left, y - rect.top)
      },
      leave() {
        magic?.leave()
      },
    },
    fit,
  )
  if (options.snapshot?.view) orbit.restore(options.snapshot.view)

  function fit(pitch: number) {
    if (cached?.pitch === pitch) return cached.view
    const view = calculateFraming(
      [...tree.rings, ...photos.frameRings, ...(magic?.rings ?? [])],
      width,
      height,
      band ?? { top: 0, bottom: height },
      tree.settings.treeScale,
      pitch,
      camera.fov,
    )
    if (width > 1 && height > 1) {
      camera.setViewOffset(
        width,
        height,
        view.offsetX,
        view.offset,
        width,
        height,
      )
    }
    // Blend the safe distance only. The orbit's owner, angles and zoom stay intact.
    if (structure.spread > 0) {
      const expanded = calculateFraming(
        [...tree.rings, { y: 0, radius: 2.6 }, { y: 4.85, radius: 2.6 }],
        width,
        height,
        band ?? { top: 0, bottom: height },
        tree.settings.treeScale,
        pitch,
        camera.fov,
      )
      view.distance +=
        Math.max(0, expanded.distance - view.distance) * structure.spread
    }
    cached = { pitch, view }
    return view
  }

  function pick(x: number, y: number): OrbitTarget | undefined {
    if (
      structure.state !== 'whole' ||
      viewing ||
      sealed ||
      lost ||
      elapsed < timeline.pickAt
    )
      return
    const rect = surface.getBoundingClientRect()
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom)
      return
    const photo = photos.pick(
      camera,
      ((x - rect.left) / rect.width) * 2 - 1,
      1 - ((y - rect.top) / rect.height) * 2,
      tree.blockers(),
    )
    if (photo) return `photo:${photo}`
    return magic?.pick(x - rect.left, y - rect.top)
  }

  surface.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse') return
      mouse = { x: event.clientX, y: event.clientY }
      requestFrame()
    },
    { signal },
  )
  surface.addEventListener(
    'pointerleave',
    () => {
      mouse = undefined
      requestFrame()
    },
    { signal },
  )

  function requestFrame() {
    if (!frame && !document.hidden && !lost && !sealed && !disposed && !failed)
      frame = requestAnimationFrame(render)
  }

  function suspend() {
    magic?.cancel()
    orbit.cancel()
    cancelAnimationFrame(frame)
    frame = 0
    lastFrame = 0
  }

  function setForming(forming: boolean) {
    if (forming === animatingFormation) return
    animatingFormation = forming
    options.onFormationChange(forming)
  }

  function fail(error: unknown) {
    failed = true
    suspend()
    options.onFailure(error)
  }

  function watchRecovery() {
    clearTimeout(recovery)
    if (lost && !document.hidden) {
      recovery = setTimeout(
        () => fail(new Error('WebGL context restoration timed out')),
        8000,
      )
    }
  }

  function render(now: number) {
    frame = 0
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0
    lastFrame = now
    lifetime += dt
    const settings = tree.settings
    elapsed = advanceFormation(elapsed, dt, formationDuration, viewing)
    const phases = formationAt(elapsed, timeline)
    if (phases.complete) setForming(false)

    if (!viewing && structure.state !== 'whole') {
      const before = structure.spread
      structure.advance(dt)
      if (before !== structure.spread) cached = undefined
      publish()
    }
    const direction = director.sample(elapsed, reduced)
    options.onDirection(direction)
    const yaw = orbit.update(
      camera,
      dt,
      auto ? phases.rotation * settings.rotationSpeed : 0,
      !reduced,
      direction.distance,
    )
    tree.update({
      spread: structure.spread,
      driftTime: structure.time,
      rhythm: reduced ? 0 : options.rhythm(),
      camera,
      yaw,
      dt,
      time: reduced ? 0 : lifetime,
      reduced,
      phases,
    })
    photos.animate(elapsed, structure.spread)
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    magic?.update(
      dt,
      phases.complete && !viewing && structure.state === 'whole',
      reduced,
      width,
      height,
      renderer.getPixelRatio(),
    )
    const hovered =
      mouse && !orbit.interacting() ? pick(mouse.x, mouse.y) : undefined
    photos.hover(hovered?.startsWith('photo:') ? hovered.slice(6) : undefined)
    surface.classList.toggle(
      'has-photo',
      Boolean(hovered && hovered !== 'dust'),
    )
    try {
      renderer.render(scene, camera)
      if (shaderFailed) throw new Error('WebGL shader linking failed')
      if (checkGpu) {
        checkGpu = false
        const gl = renderer.getContext()
        const error = gl.getError()
        if (
          error === gl.OUT_OF_MEMORY ||
          error === gl.INVALID_FRAMEBUFFER_OPERATION
        )
          throw new Error('WebGL could not allocate rendering resources')
        options.onFirstFrame()
      }
    } catch (error) {
      fail(error)
      return
    }

    if (
      !reduced ||
      (!viewing && ((auto && settings.rotationSpeed > 0) || animatingFormation))
    )
      requestFrame()
    else lastFrame = 0
  }

  function resize() {
    if (lost || !surface.clientWidth || !surface.clientHeight) return
    width = surface.clientWidth
    height = surface.clientHeight
    cached = undefined
    const dpr = Math.min(
      devicePixelRatio,
      quality.pixelRatio,
      Math.sqrt(quality.pixelBudget / (width * height)),
      maxBufferEdge / Math.max(width, height),
    )
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    tree.resize(dpr, height)
    requestFrame()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(surface)

  function releaseGpu() {
    if (resourcesReleased) return
    resourcesReleased = true
    magic?.dispose()
    magic = undefined
    photos.dispose()
    tree.dispose()
    renderer.dispose()
  }

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) suspend()
      else requestFrame()
      watchRecovery()
    },
    { signal },
  )
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      lost = true
      suspend()
      canvas.style.visibility = 'hidden'
      // Retire the old caches while their context is still lost. The restore
      // event is a readiness signal for a fresh canvas and renderer.
      releaseGpu()
      options.onContextLost()
      watchRecovery()
    },
    { signal },
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      clearTimeout(recovery)
      options.onContextRestored()
    },
    { signal },
  )

  surface.append(canvas)
  resize()
  options.onFormationChange(animatingFormation)

  return {
    tier,
    command(action: StructureCommand) {
      const enabled =
        !lost &&
        !failed &&
        !disposed &&
        !sealed &&
        !viewing &&
        !reduced &&
        !document.hidden &&
        !animatingFormation
      if (!structure.command(action, action === 'cancel' || enabled)) return
      magic?.cancel()
      cached = undefined
      publish()
      requestFrame()
    },
    async capture(edge: number) {
      if (
        lost ||
        failed ||
        disposed ||
        sealed ||
        viewing ||
        checkGpu ||
        document.hidden ||
        !photos.ready()
      )
        throw new Error('Scene not ready')
      return captureScene(
        renderer,
        scene,
        camera,
        tree,
        width,
        height,
        edge,
        maxBufferEdge,
      )
    },
    snapshot() {
      return {
        structure: structure.snapshot(),
        lifetime,
        manual: director.sample(elapsed).owner === 'manual',
        view: orbit.snapshot(),
        origin: launchPoint,
        elapsed,
      }
    },
    setSafeBand(value: SafeBand) {
      if (
        band?.top === value.top &&
        band.bottom === value.bottom &&
        band.left === value.left &&
        band.right === value.right
      )
        return
      band = value
      cached = undefined
      requestFrame()
    },
    setSealed(value: boolean) {
      sealed = value
      if (sealed) suspend()
      else requestFrame()
    },
    illuminate(name: 'top' | 'branch') {
      if (structure.state === 'whole') magic?.trigger(name)
      requestFrame()
    },
    setMagic(value: MagicSettings) {
      const old = options.magic
      options.magic = value
      if (
        lost ||
        disposed ||
        (old.gift === value.gift &&
          old.trail === value.trail &&
          old.ornaments === value.ornaments)
      )
        return
      magic?.dispose()
      magic = buildMagic(value)
      cached = undefined
      requestFrame()
    },
    setSettings(value: SceneSettings) {
      if (tree.settings.treeScale !== value.treeScale) cached = undefined
      tree.setSettings(value)
      requestFrame()
    },
    setPhotos(value: readonly Photo[]) {
      if (lost) return
      const previous = photos.frameRings
      photos.update(value)
      if (previous !== photos.frameRings) cached = undefined
      requestFrame()
    },
    setViewer(active: boolean, id?: string) {
      if (viewing !== active) orbit.hold(active)
      if (active) magic?.cancel()
      viewing = active
      mouse = undefined
      photos.hide(id)
      requestFrame()
    },
    projectPhoto(id: string) {
      if (!lost && structure.state === 'whole')
        return photos.project(
          id,
          camera,
          surface.getBoundingClientRect(),
          tree.blockers(),
        )
    },
    replay(immediate = false, origin?: DOMRect) {
      structure.reset()
      cached = undefined
      publish()
      magic?.reset()
      orbit.cancel()
      if (tree.launch) {
        const rect = surface.getBoundingClientRect()
        launchPoint = [
          origin
            ? (2 * (origin.x + origin.width / 2 - rect.x)) / rect.width - 1
            : 0,
          origin
            ? 1 - (2 * (origin.y + origin.height / 2 - rect.y)) / rect.height
            : -0.48,
        ]
        tree.launch(...launchPoint)
      }
      if (
        options.director &&
        (!immediate || director.sample(elapsed).owner === 'director')
      ) {
        director.replay()
        orbit.restore({ yaw: 0.14, pitch: 0.135, zoom: 1 })
      }
      elapsed = immediate ? formationDuration : 0
      setForming(!immediate)
      requestFrame()
    },
    setDirector(value: boolean) {
      if (!value && director.sample(elapsed).owner === 'director')
        orbit.restore({ ...orbit.snapshot(), zoom: 1 })
      options.director = value
      director.setEnabled(value)
      requestFrame()
    },
    setAutoRotate(value: boolean) {
      auto = value
      requestFrame()
    },
    setReducedMotion(value: boolean) {
      magic?.cancel()
      reduced = value
      if (value) {
        structure.reset()
        cached = undefined
        publish()
        if (director.sample(elapsed).owner === 'director')
          orbit.restore({ ...orbit.snapshot(), zoom: 1 })
        elapsed = formationDuration
        setForming(false)
      }
      requestFrame()
    },
    resetView: orbit.reset,
    dispose() {
      if (disposed) return
      disposed = true
      structure.dispose()
      suspend()
      clearTimeout(recovery)
      observer.disconnect()
      listeners.abort()
      orbit.dispose()
      releaseGpu()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
      scene.clear()
      canvas.remove()
      surface.classList.remove('has-photo')
    },
  }
}

export type WinterScene = ReturnType<typeof createWinterScene>
