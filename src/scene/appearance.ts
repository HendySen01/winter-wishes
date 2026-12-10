import { Color, MathUtils } from 'three'
import { normalizeScene, themes } from '../draft/model'
import type { SceneSettings } from '../draft/model'
import type { createOrnaments, createRibbon, createStar } from './decorations'
import type { createParticles } from './particles'

type ParticleBatch = ReturnType<typeof createParticles>
type Tint = {
  uTintMix: { value: number }
  uTint?: { value: Color }
  uPrimary?: { value: Color }
  uSecondary?: { value: Color }
}

export function createAppearance(
  needles: ParticleBatch,
  snow: ParticleBatch,
  dust: ParticleBatch,
  ribbonPoints: ParticleBatch,
  ribbon: ReturnType<typeof createRibbon>,
  ornaments: ReturnType<typeof createOrnaments>,
  star: ReturnType<typeof createStar>,
  initial: SceneSettings,
) {
  let state = normalizeScene(initial)
  const target = new Color()
  let settling = true
  let snap = true

  function color(
    uniform: { value: Color } | undefined,
    hex: string,
    alpha: number,
  ) {
    if (!uniform) return
    target.set(hex).convertLinearToSRGB()
    uniform.value.lerp(target, alpha)
    settling ||=
      Math.abs(uniform.value.r - target.r) +
        Math.abs(uniform.value.g - target.g) +
        Math.abs(uniform.value.b - target.b) >
      0.005
  }

  function tint(
    uniforms: Tint,
    primary: string,
    active: boolean,
    alpha: number,
    secondary = primary,
  ) {
    uniforms.uTintMix.value = MathUtils.lerp(
      uniforms.uTintMix.value,
      Number(active),
      alpha,
    )
    settling ||= Math.abs(uniforms.uTintMix.value - Number(active)) > 0.001
    color(uniforms.uTint ?? uniforms.uPrimary, primary, alpha)
    color(uniforms.uSecondary, secondary, alpha)
  }

  function density(batch: ParticleBatch, value: number) {
    batch.points.geometry.setDrawRange(
      0,
      Math.round(batch.points.geometry.attributes.position.count * value),
    )
  }

  return {
    set(value: SceneSettings) {
      state = normalizeScene(value)
      settling = true
    },
    update(dt: number, reduced: boolean) {
      if (!settling) return
      settling = false
      const blend =
        snap || reduced ? 1 : 1 - Math.exp(-14 * Math.max(dt, 1 / 120))
      snap = false
      const preset = themes[state.theme]
      const customTree =
        state.treePrimary !== themes.rose.treePrimary ||
        state.treeSecondary !== themes.rose.treeSecondary
      const customRibbon = state.ribbonColor !== themes.rose.ribbonColor
      const themed = state.theme !== 'rose'
      tint(
        needles.uniforms,
        state.treePrimary,
        customTree,
        blend,
        state.treeSecondary,
      )
      tint(
        ribbonPoints.uniforms,
        state.ribbonColor,
        customRibbon,
        blend,
        preset.star,
      )
      tint(snow.uniforms, preset.snow, themed, blend)
      tint(dust.uniforms, preset.dust, themed, blend, preset.star)
      tint(ribbon.appearance, state.ribbonColor, customRibbon, blend)
      tint(ornaments.appearance, preset.ornament, themed, blend)
      tint(star.appearance, preset.star, themed, blend)
      needles.uniforms.uBrightness.value = state.treeBrightness
      ribbon.appearance.uBrightness.value = state.ribbonBrightness
      ribbon.appearance.uWidth.value = state.ribbonWidth
      ribbonPoints.uniforms.uBrightness.value = state.ribbonBrightness
      ribbon.ribbon.visible = ribbonPoints.points.visible = state.ribbonVisible
      snow.points.visible = state.snowVisible
      snow.uniforms.uSize.value = state.snowSize
      snow.uniforms.uBrightness.value = state.snowOpacity
      dust.points.visible = state.dustVisible
      dust.uniforms.uBrightness.value = state.dustBrightness
      density(needles, state.treeDensity)
      density(snow, state.snowDensity)
    },
    get settings() {
      return state
    },
  }
}
