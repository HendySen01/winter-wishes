import { Group, Matrix4, Mesh, Points, Vector3 } from 'three'
import type { AvailableTemplate } from '../art/templates'
import type { SceneSettings } from '../draft/model'
import type { SceneQuality } from './config'
import { createAppearance } from './appearance'
import { createOrnaments, createRibbon, createStar } from './decorations'
import { ringsFor } from './framing'
import { createParticles } from './particles'
import { layoutPhotos } from './photos'
import type { TreeRenderer } from './treeRenderer'

const toppers = { 'open-star': createStar }

export function createStardust(
  quality: SceneQuality,
  settings: SceneSettings,
  topper: AvailableTemplate['topper'],
): TreeRenderer {
  const root = new Group()
  const environment = new Group()
  const needles = createParticles('tree', quality)
  const snow = createParticles('snow', quality)
  const dust = createParticles('dust', quality)
  const ribbonPoints = createParticles('ribbon', quality)
  const ribbon = createRibbon()
  const ornaments = createOrnaments()
  const star = toppers[topper](quality.topperBevelSegments)
  const appearance = createAppearance(
    needles,
    snow,
    dust,
    ribbonPoints,
    ribbon,
    ornaments,
    star,
    settings,
  )
  const batches = [needles, snow, dust, ribbonPoints]
  const instance = new Matrix4()
  const ornamentCenters = Array.from(
    { length: ornaments.mesh.count },
    (_, index) => {
      ornaments.mesh.getMatrixAt(index, instance)
      return new Vector3().setFromMatrixPosition(instance)
    },
  )
  const rings = [
    ...ringsFor(needles.points.geometry.attributes.position, 0.025),
    ...ringsFor(ribbonPoints.points.geometry.attributes.position, 0.06),
    ...ornamentCenters.flatMap(({ x, y, z }) =>
      [-0.11, 0.11].map((dy) => ({
        y: y + dy,
        radius: Math.hypot(x, z) + 0.11,
      })),
    ),
    star.framing,
  ]
  root.add(
    needles.points,
    ribbon.ribbon,
    ribbonPoints.points,
    ornaments.mesh,
    star.root,
  )
  environment.add(snow.points, dust.points)
  const owned = [...root.children, environment]
  let snowTime = 0

  return {
    root,
    environment,
    rings,
    layoutPhotos: (photos) => layoutPhotos(photos, ornamentCenters),
    get settings() {
      return appearance.settings
    },
    setSettings: appearance.set,
    resize(dpr, height) {
      for (const { uniforms } of batches) uniforms.uPixelRatio.value = dpr
      const shortPreview = Math.max(0.64, Math.min(1, height / 360))
      needles.uniforms.uPixelRatio.value *= shortPreview
      ribbonPoints.uniforms.uPixelRatio.value *= shortPreview
    },
    update({ camera, yaw, dt, time, reduced, phases }) {
      snowTime += dt * appearance.settings.snowSpeed
      appearance.update(dt, reduced)
      root.scale.setScalar(appearance.settings.treeScale)
      root.rotation.y = yaw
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
      star.update(phases.star, yaw, time, camera)
    },
    blockers: () => (ornaments.reveal.value >= 0.91 ? [ornaments.mesh] : []),
    dispose() {
      for (const parent of owned)
        parent.traverse((object) => {
          if (object instanceof Mesh || object instanceof Points) {
            object.geometry.dispose()
            const materials = Array.isArray(object.material)
              ? object.material
              : [object.material]
            for (const material of materials) material.dispose()
          }
        })
      ornaments.mesh.dispose()
    },
  }
}
