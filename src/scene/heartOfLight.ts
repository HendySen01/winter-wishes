import {
  AdditiveBlending,
  Color,
  Vector2,
  Group,
  Points,
  ShaderMaterial,
} from 'three'
import { heartOfLight } from '../art/templates'
import { themes } from '../draft/model'
import type { SceneSettings } from '../draft/model'
import type { HeartQuality } from './config'
import { heartProfiles, smoothStep } from './config'
import { ringsFor } from './framing'
import { createParticles } from './particles'
import { layoutPhotos } from './photos'
import { fanRadius, heartCenter, lightGeometry } from './heartGeometry'
import type { LightLayer } from './heartGeometry'
import type { TreeRenderer } from './treeRenderer'
import vertexShader from './shaders/heart.vert?raw'
import fragmentShader from './shaders/heart.frag?raw'

export function createHeartOfLight(
  quality: HeartQuality,
  initial: SceneSettings,
  topper: 'heart',
): TreeRenderer {
  const root = new Group(),
    environment = new Group()
  const snow = createParticles('snow', quality),
    dust = createParticles('dust', quality)
  environment.add(snow.points, dust.points)
  const shared = {
    launchPoint: { value: new Vector2(0, -0.48) },
    primary: { value: new Color() },
    pearl: { value: new Color() },
    ribbonColor: { value: new Color() },
    clockTime: { value: 0 },
    elapsed: { value: 0 },
    pixels: { value: 1 },
    pulse: { value: 1 },
    widthScale: { value: 1 },
  }
  function layer(name: LightLayer, count: number) {
    const uniforms = {
      ...shared,
      brightness: { value: 1 },
      reveal: { value: 0 },
    }
    const points = new Points(
      lightGeometry(name, count),
      new ShaderMaterial({
        defines: { [name.toUpperCase()]: 1, HEART_Y: heartCenter },
        vertexShader,
        fragmentShader,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    points.name = name
    points.frustumCulled = false
    root.add(points)
    return { points, uniforms }
  }
  const fan = layer('fan', quality.needles),
    ribbon = layer('ribbon', quality.ribbon),
    heart = layer(topper, quality.heart),
    trail = layer('trail', quality.trail)
  const owned = [fan, ribbon, heart, trail, snow, dust]
  const rings = [
    ...ringsFor(fan.points.geometry.attributes.position, 0.04),
    ...ringsFor(ribbon.points.geometry.attributes.position, 0.055),
    ...ringsFor(heart.points.geometry.attributes.position, 0.09),
    { y: -0.12, radius: 1.86 },
  ]
  let settings = initial,
    snowTime = 0
  function setSettings(value: SceneSettings) {
    settings = value
    shared.primary.value.set(value.treePrimary).convertLinearToSRGB()
    shared.pearl.value.set(value.treeSecondary).convertLinearToSRGB()
    shared.ribbonColor.value.set(value.ribbonColor).convertLinearToSRGB()
    shared.widthScale.value = value.ribbonWidth
    fan.points.geometry.setDrawRange(
      0,
      Math.round(quality.needles * value.treeDensity),
    )
    fan.uniforms.brightness.value = value.treeBrightness
    ribbon.uniforms.brightness.value = value.ribbonBrightness
    snow.points.geometry.setDrawRange(
      0,
      Math.round(quality.snow * value.snowDensity),
    )
    snow.points.visible = value.snowVisible
    snow.uniforms.uSize.value = value.snowSize
    snow.uniforms.uTintMix.value = 1
    snow.uniforms.uPrimary.value
      .set(themes[value.theme].snow)
      .convertLinearToSRGB()
    snow.uniforms.uSecondary.value.copy(shared.pearl.value)
    dust.points.visible = value.dustVisible
    dust.uniforms.uSize.value = 1.55
    dust.uniforms.uTintMix.value = 1
    dust.uniforms.uPrimary.value.copy(shared.primary.value)
    dust.uniforms.uSecondary.value.copy(shared.pearl.value)
  }
  setSettings(initial)
  return {
    root,
    environment,
    rings,
    layoutPhotos: (photos) => layoutPhotos(photos, [], fanRadius),
    launch(x, y) {
      shared.launchPoint.value.set(x, y)
    },
    get settings() {
      return settings
    },
    setSettings,
    resize(dpr, height) {
      shared.pixels.value =
        dpr *
        Math.max(0.56, Math.min(1.25, height / 810)) *
        Math.pow(heartProfiles.ultra.needles / quality.needles, 0.33)
      snow.uniforms.uPixelRatio.value = dust.uniforms.uPixelRatio.value = dpr
    },
    update({ yaw, time, dt, reduced, phases }) {
      const elapsed = phases.tree * heartOfLight.timeline.formation.duration
      root.scale.setScalar(settings.treeScale)
      root.rotation.y = yaw
      // Let the volumetric pendant swivel without turning its rim edge-on.
      const swing = Math.sin(yaw)
      heart.points.rotation.y = 0.54 * swing - yaw
      heart.uniforms.brightness.value = 1 - 0.12 * swing * swing
      shared.clockTime.value = time
      shared.elapsed.value = elapsed
      shared.pulse.value = reduced
        ? 1
        : 1 +
          0.035 * Math.sin(time * 2) +
          0.09 * Math.exp(-(((elapsed - 8) / 0.2) ** 2))
      fan.points.visible = elapsed > 2.38
      trail.points.visible = elapsed < 3.4
      ribbon.points.visible = settings.ribbonVisible && phases.ribbon > 0
      ribbon.uniforms.reveal.value = phases.ribbon
      heart.points.visible = phases.star > 0
      heart.uniforms.reveal.value = phases.star
      snowTime += dt * settings.snowSpeed
      snow.uniforms.uTime.value = reduced ? 0 : snowTime
      snow.uniforms.uBrightness.value =
        settings.snowOpacity * (0.18 + 0.82 * smoothStep(6, 9, elapsed))
      dust.uniforms.uTime.value = time
      dust.uniforms.uFormation.value = phases.tree
      dust.uniforms.uBrightness.value =
        settings.dustBrightness * (0.18 + 0.82 * smoothStep(3, 5, elapsed))
    },
    blockers: () => [],
    dispose() {
      for (const { points } of owned) {
        points.geometry.dispose()
        points.material.dispose()
      }
    },
  }
}
