import {
  Group,
  Matrix4,
  Vector3,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  WebGLRenderer,
} from 'three'
import { formationDuration, qualityProfiles } from './config'
import { createOrnaments, createRibbon, createStar } from './decorations'
import { formationAt } from './formation'
import { createOrbit } from './orbit'
import { createParticles } from './particles'
import { createPhotoAnchors } from './photos'
import { createAppearance } from './appearance'
import { calculateFraming, ringsFor } from './framing'
import type { SafeBand } from './framing'
import type { SceneSettings } from '../draft/model'
import type { Photo } from '../memories/model'

interface SceneOptions {
  reducedMotion: boolean
  autoRotate: boolean
  settings: SceneSettings
  onContextChange: (lost: boolean) => void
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
    antialias: false,
    depth: true,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!context) throw new Error('WebGL 2 is unavailable')
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: false,
  })
  renderer.setClearColor(0x000000, 0)
  surface.append(canvas)

  const small =
    matchMedia('(pointer: coarse)').matches || surface.clientWidth < 680
  const quality = small ? qualityProfiles.mobile : qualityProfiles.desktop
  const scene = new Scene()
  const camera = new PerspectiveCamera(38, 1, 0.12, 80)
  const tree = new Group()
  const needles = createParticles('tree', quality)
  const snow = createParticles('snow', quality)
  const dust = createParticles('dust', quality)
  const ribbonPoints = createParticles('ribbon', quality)
  const ribbon = createRibbon()
  const ornaments = createOrnaments()
  const star = createStar()
  const appearance = createAppearance(
    needles,
    snow,
    dust,
    ribbonPoints,
    ribbon,
    ornaments,
    star,
    options.settings,
  )
  const instance = new Matrix4()
  const ornamentCenters = Array.from(
    { length: ornaments.mesh.count },
    (_, index) => {
      ornaments.mesh.getMatrixAt(index, instance)
      return new Vector3().setFromMatrixPosition(instance)
    },
  )
  const photos = createPhotoAnchors(ornamentCenters, requestFrame)
  photos.update(options.photos)
  const batches = [needles, snow, dust, ribbonPoints]
  const coreRings = [
    ...ringsFor(needles.points.geometry.attributes.position, 0.025),
    ...ringsFor(ribbonPoints.points.geometry.attributes.position, 0.03),
    ...ornamentCenters.flatMap(({ x, y, z }) =>
      [-0.11, 0.11].map((dy) => ({
        y: y + dy,
        radius: Math.hypot(x, z) + 0.11,
      })),
    ),
    { y: 5.13, radius: 0.3 },
  ]
  tree.add(
    needles.points,
    ribbon.ribbon,
    ribbonPoints.points,
    ornaments.mesh,
    star.root,
    photos.group,
  )
  scene.add(tree, snow.points, dust.points)

  const listeners = new AbortController()
  const { signal } = listeners
  let frame = 0
  let lastFrame = 0
  let lifetime = 0
  let snowTime = 0
  let reduced = options.reducedMotion
  let elapsed = reduced ? formationDuration : 0
  let auto = options.autoRotate
  let animatingFormation = !reduced
  let lost = false
  let disposed = false
  let viewing = false
  let sealed = false
  let width = 1
  let height = 1
  let band: SafeBand | undefined
  let cached:
    { pitch: number; view: ReturnType<typeof calculateFraming> } | undefined
  let mouse: { x: number; y: number } | undefined
  const orbit = createOrbit(
    surface,
    requestFrame,
    {
      pick,
      open: options.onPhotoOpen,
    },
    fit,
  )

  function fit(pitch: number) {
    if (cached?.pitch === pitch) return cached.view
    const view = calculateFraming(
      [...coreRings, ...photos.frameRings],
      width,
      height,
      band ?? { top: 0, bottom: height },
      appearance.settings.treeScale,
      pitch,
      camera.fov,
    )
    if (width > 1 && height > 1) {
      camera.setViewOffset(width, height, 0, view.offset, width, height)
    }
    cached = { pitch, view }
    return view
  }

  function blockers() {
    // Ball geometry fully matches its CPU-side instances once revealed.
    return ornaments.reveal.value >= 0.91 ? [ornaments.mesh] : []
  }

  function pick(x: number, y: number) {
    if (viewing || sealed || lost || elapsed < 4.72) return
    const rect = surface.getBoundingClientRect()
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom)
      return
    return photos.pick(
      camera,
      ((x - rect.left) / rect.width) * 2 - 1,
      1 - ((y - rect.top) / rect.height) * 2,
      blockers(),
    )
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
    if (!frame && !document.hidden && !lost && !sealed && !disposed)
      frame = requestAnimationFrame(render)
  }

  function suspend() {
    cancelAnimationFrame(frame)
    frame = 0
    lastFrame = 0
  }

  function setForming(forming: boolean) {
    if (forming === animatingFormation) return
    animatingFormation = forming
    options.onFormationChange(forming)
  }

  function render(now: number) {
    frame = 0
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0
    lastFrame = now
    lifetime += dt
    const settings = appearance.settings
    snowTime += dt * settings.snowSpeed
    appearance.update(dt, reduced)
    tree.scale.setScalar(settings.treeScale)
    if (!viewing) elapsed = Math.min(formationDuration, elapsed + dt)
    const phases = formationAt(elapsed)
    if (phases.complete) setForming(false)

    tree.rotation.y = orbit.update(
      camera,
      dt,
      auto ? phases.rotation * settings.rotationSpeed : 0,
      !reduced,
    )
    const time = reduced ? 0 : lifetime
    for (const { uniforms } of batches) {
      uniforms.uTime.value = time
      uniforms.uFormation.value = phases.tree
      uniforms.uReveal.value = phases.ribbon
      uniforms.uMotion.value = reduced ? 0 : 1
    }
    snow.uniforms.uTime.value = reduced ? 0 : snowTime
    ribbon.reveal.value = phases.ribbon
    ribbon.time.value = time
    ornaments.reveal.value = phases.ornaments
    ornaments.mesh.visible = phases.ornaments > 0
    star.root.visible = phases.star > 0
    star.intensity.value = phases.star * (0.82 + 0.065 * Math.sin(time * 1.7))
    star.root.scale.setScalar(0.7 + phases.star * 0.3)
    star.root.rotation.y = -tree.rotation.y
    star.glow.quaternion.copy(camera.quaternion)
    star.mesh.rotation.y = 0.16 * Math.sin(time * 0.6)
    photos.animate(elapsed)
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    const hovered =
      mouse && !orbit.interacting() ? pick(mouse.x, mouse.y) : undefined
    photos.hover(hovered)
    surface.classList.toggle('has-photo', Boolean(hovered))
    renderer.render(scene, camera)

    if (
      !reduced ||
      (!viewing && ((auto && settings.rotationSpeed > 0) || animatingFormation))
    )
      requestFrame()
    else lastFrame = 0
  }

  function resize() {
    if (!surface.clientWidth || !surface.clientHeight) return
    width = surface.clientWidth
    height = surface.clientHeight
    cached = undefined
    const dpr = Math.min(
      devicePixelRatio,
      quality.pixelRatio,
      Math.sqrt(quality.pixelBudget / (width * height)),
    )
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    for (const { uniforms } of batches) uniforms.uPixelRatio.value = dpr
    // Keep short preview canvases from clumping bright branch and ribbon sprites.
    const shortPreview = Math.max(0.64, Math.min(1, height / 360))
    needles.uniforms.uPixelRatio.value *= shortPreview
    ribbonPoints.uniforms.uPixelRatio.value *= shortPreview
    requestFrame()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(surface)

  function releaseSceneResources() {
    scene.traverse((object) => {
      if (object.parent === photos.group) return
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry.dispose()
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material]
        for (const material of materials) material.dispose()
      }
      if (object === ornaments.mesh) ornaments.mesh.dispose()
    })
  }

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) suspend()
      else requestFrame()
    },
    { signal },
  )
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      lost = true
      suspend()
      // Detach Three.js disposal listeners for the lost GL objects. The
      // CPU-side scene data will be uploaded again after the context restores.
      releaseSceneResources()
      options.onContextChange(true)
    },
    { signal },
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = false
      options.onContextChange(false)
      resize()
    },
    { signal },
  )

  resize()
  options.onFormationChange(animatingFormation)

  return {
    setSafeBand(value: SafeBand) {
      if (band?.top === value.top && band.bottom === value.bottom) return
      band = value
      cached = undefined
      requestFrame()
    },
    setSealed(value: boolean) {
      sealed = value
      if (sealed) suspend()
      else requestFrame()
    },
    setSettings(value: SceneSettings) {
      if (appearance.settings.treeScale !== value.treeScale) cached = undefined
      appearance.set(value)
      requestFrame()
    },
    setPhotos(value: readonly Photo[]) {
      const previous = photos.frameRings
      photos.update(value)
      if (previous !== photos.frameRings) cached = undefined
      requestFrame()
    },
    setViewer(active: boolean, id?: string) {
      if (viewing !== active) orbit.hold(active)
      viewing = active
      mouse = undefined
      photos.hide(id)
      requestFrame()
    },
    projectPhoto(id: string) {
      if (!lost)
        return photos.project(
          id,
          camera,
          surface.getBoundingClientRect(),
          blockers(),
        )
    },
    replay(immediate = false) {
      elapsed = immediate ? formationDuration : 0
      setForming(!immediate)
      requestFrame()
    },
    setAutoRotate(value: boolean) {
      auto = value
      requestFrame()
    },
    setReducedMotion(value: boolean) {
      reduced = value
      if (value) {
        elapsed = formationDuration
        setForming(false)
      }
      requestFrame()
    },
    resetView: orbit.reset,
    dispose() {
      if (disposed) return
      disposed = true
      suspend()
      observer.disconnect()
      listeners.abort()
      orbit.dispose()
      photos.dispose()
      releaseSceneResources()
      renderer.dispose()
      renderer.forceContextLoss()
      scene.clear()
      canvas.remove()
    },
  }
}

export type WinterScene = ReturnType<typeof createWinterScene>
