import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Mesh,
  Points,
  ShaderMaterial,
  type Group,
} from 'three'
import { themes, type TopperId, type SceneSettings } from '../draft/model'
import { qualityProfiles, heartProfiles, type Quality } from './config'
import { createStar } from './decorations'
import { flakeY, iceGeometry } from './crystalGeometry'
import { lightGeometry, heartCenter } from './heartGeometry'
import { ringsFor, type Ring } from './framing'
import type { TreeRenderer } from './treeRenderer'
import crystalVertex from './shaders/crystal.vert?raw'
import vertexShader from './shaders/heart.vert?raw'
import fragmentShader from './shaders/heart.frag?raw'

export function createIceBatch(
  {
    geometry,
    matrices,
  }: Pick<ReturnType<typeof iceGeometry>, 'geometry' | 'matrices'>,
  shared: {
    pearl: { value: Color }
    elapsed: { value: number }
    topper: { value: number }
  },
) {
  const ice = new InstancedMesh(
    geometry,
    new ShaderMaterial({
      uniforms: {
        driftTime: { value: 0 },
        spread: { value: 0 },
        rhythm: { value: 0 },
        ...shared,
        rose: { value: new Color() },
        brightness: { value: 1 },
      },
      vertexShader: crystalVertex,
      defines: { FLAKE_Y: flakeY },
      fragmentShader: `
      varying vec3 light;
      varying float depthTint;
      void main(){
        // Approximate the reflected inner girdle without sampling the framebuffer.
        float band=1.-smoothstep(0.,.115,abs(depthTint-.68));
        vec3 glass=light*mix(vec3(.72,.55,.87),vec3(1.),smoothstep(.12,.78,depthTint));
        gl_FragColor=vec4(glass+vec3(.12,.105,.17)*band,1.);
      }`,
    }),
    matrices.length,
  )
  matrices.forEach((m, i) => ice.setMatrixAt(i, m))

  return ice
}
interface Topper {
  root: Group | Points | InstancedMesh
  pulse?(intensity: number): void
  anchor: number
  rings: Ring[]
  resize?: (dpr: number, height: number) => void
  set: (settings: SceneSettings) => void
  update: TreeRenderer['update']
}

function createTopper(id: Exclude<TopperId, 'none'>, tier: Quality): Topper {
  if (id === 'open-star') {
    const star = createStar(qualityProfiles[tier].topperBevelSegments)
    return {
      root: star.root,
      anchor: star.root.position.y,
      rings: [star.framing],
      set({ theme }) {
        star.appearance.uTint.value
          .set(themes[theme].star)
          .convertLinearToSRGB()
        star.appearance.uTintMix.value = Number(theme !== 'rose')
      },
      update({ phases, yaw, time, camera }) {
        star.update(phases.star, yaw, time, camera)
      },
    }
  }
  const pearl = { value: new Color() }
  if (id === 'snowflake') {
    const data = iceGeometry(0, 'flake')
    const topper = { value: 0 }
    const root = createIceBatch(data, { pearl, elapsed: { value: 0 }, topper })
    return {
      root,
      anchor: flakeY,
      rings: data.rings,
      set(settings) {
        pearl.value.set(settings.treeSecondary).convertLinearToSRGB()
        root.material.uniforms.rose.value
          .set(settings.treePrimary)
          .convertLinearToSRGB()
        root.material.uniforms.brightness.value = settings.treeBrightness
      },
      update({ phases }) {
        topper.value = phases.star
        root.visible = phases.star > 0
      },
    }
  }
  const quality = heartProfiles[tier]
  const uniforms = {
    primary: { value: new Color() },
    pearl,
    brightness: { value: 1 },
    reveal: { value: 0 },
    pulse: { value: 1 },
    clockTime: { value: 0 },
    pixels: { value: 1 },
  }
  const root = new Points(
    lightGeometry('heart', quality.heart),
    new ShaderMaterial({
      defines: { HEART: 1, HEART_Y: heartCenter },
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  )
  root.frustumCulled = false
  return {
    root,
    pulse(value) {
      uniforms.pulse.value += 0.09 * value
    },
    anchor: heartCenter,
    rings: ringsFor(root.geometry.attributes.position, 0.09),
    set(settings) {
      uniforms.primary.value.set(settings.treePrimary).convertLinearToSRGB()
      pearl.value.set(settings.treeSecondary).convertLinearToSRGB()
    },
    resize(dpr, height) {
      uniforms.pixels.value =
        dpr *
        Math.max(0.56, Math.min(1.25, height / 810)) *
        Math.pow(heartProfiles.ultra.needles / quality.needles, 0.33)
    },
    update({ yaw, time, reduced, phases }) {
      const swing = Math.sin(yaw)
      root.rotation.y = 0.54 * swing - yaw
      root.visible = phases.star > 0
      uniforms.brightness.value = 1 - 0.12 * swing * swing
      uniforms.clockTime.value = time
      uniforms.reveal.value = phases.star
      uniforms.pulse.value = reduced
        ? 1
        : 1 +
          0.035 * Math.sin(time * 2) +
          0.09 * Math.sin(Math.PI * phases.star ** 8)
    },
  }
}

// Crystal's native snowflake shares its depth-writing batch and disposal.
export function withTopper(
  tree: TreeRenderer,
  id: TopperId,
  tier: Quality,
  batched = false,
): TreeRenderer {
  if (id === 'none') return tree
  if (batched && id === 'snowflake') {
    tree.topperY = flakeY
    return tree
  }
  const top = createTopper(id, tier)
  tree.topperY = top.anchor
  tree.pulseTop = top.pulse
  top.root.name = id
  tree.root.add(top.root)
  top.set(tree.settings)
  const { setSettings, resize, update, dispose } = tree
  tree.rings = [...tree.rings, ...top.rings]
  tree.setSettings = (settings) => {
    setSettings(settings)
    top.set(settings)
  }
  tree.resize = (d, h) => {
    resize(d, h)
    top.resize?.(d, h)
  }
  tree.update = (frame) => {
    update(frame)
    top.update(frame)
  }
  tree.dispose = () => {
    top.root.traverse((o) => {
      if (o instanceof Mesh || o instanceof Points) {
        o.geometry.dispose()
        o.material.dispose()
      }
      if (o instanceof InstancedMesh) o.dispose()
    })
    dispose()
  }
  return tree
}
