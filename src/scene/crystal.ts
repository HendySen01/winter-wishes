import {
  AdditiveBlending,
  Color,
  Group,
  Points,
  ShaderMaterial,
  Vector2,
} from 'three'
import { crystal } from '../art/templates'
import type { SceneSettings } from '../draft/model'
import { themes } from '../draft/model'
import type { CrystalQuality } from './config'
import { frostLights, iceGeometry, iceRadius } from './crystalGeometry'
import { ringsFor } from './framing'
import { createParticles } from './particles'
import { layoutPhotos } from './photos'
import type { TreeRenderer } from './treeRenderer'
import { createIceBatch, withTopper } from './topper'
import type { TopperId } from '../draft/model'
import type { Quality } from './config'
import frostVertex from './shaders/frost.vert?raw'
import glowFragment from './shaders/heart.frag?raw'

export function createCrystal(
  quality: CrystalQuality,
  initial: SceneSettings,
  topper: TopperId = 'snowflake',
  tier: Quality = 'ultra',
): TreeRenderer {
  const root = new Group(),
    environment = new Group()
  const snow = createParticles('snow', quality),
    dust = createParticles('dust', quality)
  environment.add(snow.points, dust.points)
  const { geometry, matrices, topperCount, rings, tips } = iceGeometry(
    quality.needles,
    topper === 'snowflake' ? 'full' : 'branches',
  )
  const shared = {
    clockTime: { value: 0 },
    driftTime: { value: 0 },
    spread: { value: 0 },
    rhythm: { value: 0 },
    pearl: { value: new Color() },
    elapsed: { value: 0 },
    topper: { value: 0 },
  }
  const ice = createIceBatch({ geometry, matrices }, shared)
  ice.name = 'crystal'
  ice.frustumCulled = false
  const glow = {
    ...shared,
    pixels: { value: 1 },
    launchPoint: { value: new Vector2(0, -0.48) },
    reveal: { value: 0 },
    widthScale: { value: 1 },
    brightness: { value: 1 },
    ribbonColor: { value: new Color() },
  }
  const lights = new Points(
    frostLights(tips, quality.glints, quality.ribbon),
    new ShaderMaterial({
      uniforms: glow,
      vertexShader: frostVertex,
      fragmentShader: glowFragment,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  )
  lights.frustumCulled = false
  root.add(ice, lights)
  rings.push(...ringsFor(lights.geometry.attributes.position, 0.045))
  const blockers = [ice]
  let settings = initial,
    snowTime = 0
  function setSettings(value: SceneSettings) {
    settings = value
    const uniforms = ice.material.uniforms
    uniforms.rose.value.set(value.treePrimary).convertLinearToSRGB()
    shared.pearl.value.set(value.treeSecondary).convertLinearToSRGB()
    uniforms.brightness.value = value.treeBrightness
    ice.count =
      topperCount +
      Math.round((matrices.length - topperCount) * value.treeDensity)
    glow.ribbonColor.value.set(value.ribbonColor).convertLinearToSRGB()
    glow.widthScale.value = value.ribbonWidth
    glow.brightness.value = value.ribbonBrightness
    lights.geometry.setDrawRange(
      0,
      1 + quality.glints + (value.ribbonVisible ? quality.ribbon : 0),
    )
    snow.points.visible = value.snowVisible
    snow.points.geometry.setDrawRange(
      0,
      Math.round(quality.snow * value.snowDensity),
    )
    snow.uniforms.uPrimary.value
      .set(themes[value.theme].snow)
      .convertLinearToSRGB()
    snow.uniforms.uSize.value = value.snowSize
    dust.points.visible = value.dustVisible
    dust.uniforms.uPrimary.value.copy(uniforms.rose.value)
    for (const batch of [dust, snow]) {
      batch.uniforms.uTintMix.value = 1
      batch.uniforms.uSecondary.value.copy(shared.pearl.value)
    }
  }
  setSettings(initial)
  return withTopper(
    {
      root,
      environment,
      rings,
      get settings() {
        return settings
      },
      setSettings,
      launch(x, y) {
        glow.launchPoint.value.set(x, y)
      },
      layoutPhotos: (photos) => layoutPhotos(photos, [], iceRadius),
      nativeTopCount: topperCount,
      blockers: () => blockers,
      resize(dpr, height) {
        glow.pixels.value =
          dpr *
          Math.max(0.52, Math.min(1.3, height / 800)) *
          Math.pow(1800 / quality.ribbon, 0.31)
        snow.uniforms.uPixelRatio.value = dust.uniforms.uPixelRatio.value = dpr
      },
      update({
        yaw,
        dt,
        time,
        reduced,
        phases,
        spread = 0,
        rhythm = 0,
        driftTime = 0,
      }) {
        shared.driftTime.value = driftTime
        shared.spread.value = spread
        shared.rhythm.value = rhythm
        root.scale.setScalar(settings.treeScale)
        root.rotation.y = yaw
        shared.elapsed.value = phases.tree * crystal.timeline.formation.duration
        shared.topper.value = topper === 'snowflake' ? phases.star : 0
        glow.clockTime.value = time
        glow.reveal.value = phases.ribbon
        snowTime += dt * settings.snowSpeed
        snow.uniforms.uTime.value = reduced ? 0 : snowTime
        snow.uniforms.uBrightness.value =
          settings.snowOpacity * phases.ornaments
        dust.uniforms.uTime.value = time
        dust.uniforms.uFormation.value = phases.tree
        dust.uniforms.uBrightness.value = settings.dustBrightness
      },
      dispose() {
        for (const item of [ice, lights, snow.points, dust.points]) {
          item.geometry.dispose()
          item.material.dispose()
        }
        ice.dispose()
      },
    },
    topper,
    tier,
    true,
  )
}
