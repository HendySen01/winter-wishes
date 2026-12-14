import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Points,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three'
import type { observeText } from './textMask'
import type { MagicSettings, TopperId } from '../draft/model'
import type { TemplateId } from '../art/templates'
import type { Quality } from './config'
import type { TreeRenderer } from './treeRenderer'
import type { createPhotoAnchors } from './photos'
import { iceRadius } from './crystalGeometry'
import { fanRadius } from './heartGeometry'
import { canopyRadius } from './treeGeometry'
import { budgets, createEngine, createPool, type Spell } from './magicEngine'

const branches = {
  stardust: { radius: canopyRadius, gift: 1.52, branch: 2.94, ink: '#992e46' },
  'heart-of-light': {
    radius: fanRadius,
    gift: 1.65,
    branch: 2.86,
    ink: '#a43262',
  },
  crystal: { radius: iceRadius, gift: 1.47, branch: 2.89, ink: '#553e7b' },
}
function charm(gift: boolean, ink: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  c.strokeStyle = '#ffe6a8'
  c.lineWidth = 5
  c.lineJoin = 'round'
  const gradient = c.createRadialGradient(43, 43, 2, 64, 74, 68)
  gradient.addColorStop(0, '#ffe2bd')
  gradient.addColorStop(0.45, ink)
  gradient.addColorStop(1, '#24132a')
  c.fillStyle = gradient
  if (gift) {
    c.fillRect(16, 48, 96, 71)
    c.strokeRect(16, 48, 96, 71)
    c.fillRect(10, 38, 108, 23)
    c.strokeRect(10, 38, 108, 23)
    c.fillStyle = '#ffdc94'
    c.fillRect(55, 38, 18, 81)
    c.beginPath()
    c.moveTo(64, 38)
    c.bezierCurveTo(-10, 44, 21, -32, 64, 38)
    c.bezierCurveTo(138, 44, 107, -32, 64, 38)
    c.stroke()
  } else {
    c.beginPath()
    c.moveTo(64, 0)
    c.lineTo(64, 27)
    c.stroke()
    c.beginPath()
    c.arc(64, 72, 46, 0, 2 * Math.PI)
    c.fill()
    c.stroke()
    c.fillStyle = '#fff3ce'
    c.beginPath()
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 10 : 36
      c.lineTo(
        64 + r * Math.cos((i * Math.PI) / 4),
        72 + r * Math.sin((i * Math.PI) / 4),
      )
    }
    c.fill()
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  const material = new SpriteMaterial({ map, depthWrite: false })
  // Match the photo shader on both the display and the raw RGBA capture.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      'gl_FragColor = sRGBTransferOETF(gl_FragColor);',
    )
  }
  return new Sprite(material)
}
function dustBatch(tier: Quality) {
  const pool = createPool(tier)
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(
    new Float32Array(budgets[tier].capacity * 3),
    3,
  )
  const size = new BufferAttribute(new Float32Array(budgets[tier].capacity), 1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('size', size)
  const tint = { value: new Color() }
  const points = new Points(
    geometry,
    new ShaderMaterial({
      uniforms: { tint },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `attribute float size; varying float fade;
 void main(){gl_Position=vec4(position.xy,0.,1.);gl_PointSize=size;fade=1.-position.z;}`,
      fragmentShader: `uniform vec3 tint;varying float fade;
 void main(){vec2 p=abs(gl_PointCoord*2.-1.);float d=length(p);
 float ray=exp(-18.*min(p.x,p.y))*(1.-smoothstep(.08,1.,d));
 float light=.68*exp(-12.*d*d)+.48*ray+.14*(1.-smoothstep(.1,1.,d));
 gl_FragColor=vec4(mix(tint,vec3(1.),.42),fade*light);}`,
    }),
  )
  points.frustumCulled = false
  points.renderOrder = 100
  points.visible = false
  return {
    points,
    pool,
    update(dt: number, w: number, h: number, dpr: number, color: string) {
      if (!pool.count) {
        pool.update(dt, noop)
        points.visible = false
        return
      }
      tint.value.set(color).convertLinearToSRGB()
      pool.update(dt, (i, x, y, r, t) => {
        position.setXYZ(i, (x * 2) / w - 1, 1 - (y * 2) / h, t)
        size.setX(i, r * dpr * (1 - 0.58 * t))
      })
      position.needsUpdate = size.needsUpdate = true
      geometry.setDrawRange(0, pool.count)
      points.visible = pool.count > 0
    },
    dispose() {
      points.removeFromParent()
      geometry.dispose()
      points.material.dispose()
    },
  }
}
function noop() {}

export function createMagic(
  settings: MagicSettings,
  tier: Quality,
  id: TemplateId,
  topper: TopperId,
  tree: TreeRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  photos: ReturnType<typeof createPhotoAnchors>,
  open: () => void,
  mask?: ReturnType<typeof observeText>,
) {
  const engine = createEngine()
  const profile = branches[id]
  const batch =
    settings.trail || settings.ornaments ? dustBatch(tier) : undefined
  if (batch) scene.add(batch.points)
  const anchors = new Map<
    Spell,
    { position: Vector3; sprite?: Sprite; radius: number }
  >()
  const rings: { y: number; radius: number }[] = []
  function attach(
    name: 'gift' | 'branch',
    y: number,
    a: number,
    width: number,
  ) {
    const sprite = charm(name === 'gift', profile.ink)
    const r = profile.radius(y) + 0.13
    sprite.position.set(r * Math.sin(a), y, r * Math.cos(a))
    sprite.scale.setScalar(width)
    tree.root.add(sprite)
    anchors.set(name, { position: sprite.position, sprite, radius: width / 2 })
    for (const sign of [-1, 1])
      rings.push({ y: y + (sign * width) / 2, radius: r + width / 2 })
  }
  // Spread the rolling quota across long swipes, reserving space for taps.
  const reserve = settings.ornaments
    ? Math.min(24, Math.floor(budgets[tier].capacity / 3))
    : 0
  const trailRate = budgets[tier].rate - reserve
  let credit = 10
  let pulse = 0
  let w = 1,
    h = 1,
    enabled = false,
    reduced = false,
    previous = false,
    px = 0,
    py = 0
  const world = new Vector3(),
    point = new Vector3()
  function project(anchor: { position: Vector3 }) {
    world.copy(anchor.position).applyMatrix4(tree.root.matrixWorld)
    point.copy(world).project(camera)
    point.x = ((point.x + 1) * w) / 2
    point.y = ((1 - point.y) * h) / 2
  }
  function burst(name: Spell, x: number, y: number) {
    if (!batch || reduced) return
    const kind = name === 'top' ? topper : name
    const n = name === 'dust' ? 7 : 24
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n
      const s = Math.sin(a),
        c = Math.cos(a)
      const r = Math.min(100, h * 0.115) * (name === 'dust' ? 0.45 : 1)
      let dx = c,
        dy = s
      if (kind === 'heart') {
        dx = s ** 3
        dy =
          -(
            13 * c -
            5 * Math.cos(2 * a) -
            2 * Math.cos(3 * a) -
            Math.cos(4 * a)
          ) / 16
      }
      if (kind === 'snowflake' || kind === 'open-star') {
        const arms = kind === 'snowflake' ? 6 : 5
        const angle = ((i % arms) * Math.PI * 2) / arms
        dx = Math.sin(angle) * (0.45 + i / n)
        dy = -Math.cos(angle) * (0.45 + i / n)
      }
      batch.pool.emit(
        x + dx * r * 0.28,
        y + dy * r * 0.28,
        dx * r,
        dy * r - 9,
        10 + Math.random() * 12,
      )
    }
  }
  if (settings.gift) {
    attach('gift', profile.gift, -0.46, 0.41)
    engine.register('gift', 0, open)
  }
  if (settings.trail)
    engine.register('dust', 0.18, (x, y) => burst('dust', x, y))
  if (settings.ornaments) {
    attach('branch', profile.branch, 0.66, 0.34)
    if (tree.topperY !== undefined)
      anchors.set('top', {
        position: new Vector3(0, tree.topperY, 0),
        radius: topper === 'open-star' ? 0.28 : 0.43,
      })
    for (const [name, anchor] of anchors)
      if (name !== 'gift')
        engine.register(name, 0.7, () => {
          if (name === 'top' && !reduced) pulse = 0.62
          project(anchor)
          burst(name, point.x, point.y)
        })
  }
  function cancel() {
    credit = 10
    pulse = 0
    enabled = previous = false
    engine.cancel()
    batch?.pool.clear()
    if (batch) batch.points.visible = false
  }
  return {
    rings,
    update(
      dt: number,
      active: boolean,
      motionReduced: boolean,
      width: number,
      height: number,
      dpr: number,
    ) {
      w = width
      h = height
      reduced = motionReduced
      if (enabled && !active) cancel()
      if (active) credit = Math.min(10, credit + dt * trailRate)
      enabled = active
      engine.update(dt, active)
      for (const anchor of anchors.values())
        if (anchor.sprite) {
          project(anchor)
          anchor.sprite.visible = active && world.z > 0
        }
      if (active && pulse > 0) {
        pulse = Math.max(0, pulse - dt)
        tree.pulseTop?.(Math.sin((Math.PI * pulse) / 0.62))
      }
      if (active) batch?.update(dt, w, h, dpr, tree.settings.treePrimary)
    },
    pick(x: number, y: number): Spell | undefined {
      if (!enabled) return
      for (const [name, anchor] of anchors) {
        if (anchor.sprite && !anchor.sprite.visible) continue
        project(anchor)
        if (point.z > 1 || point.z < -1) continue
        const depth = -world.applyMatrix4(camera.matrixWorldInverse).z
        const radius =
          (anchor.radius *
            tree.root.scale.x *
            camera.projectionMatrix.elements[5] *
            h) /
          (2 * depth)
        if (Math.hypot(point.x - x, point.y - y) > radius) continue
        const hit = photos.obstruction(
          camera,
          (x * 2) / w - 1,
          1 - (y * 2) / h,
          tree.blockers(),
        )
        if (
          hit &&
          -hit.point.applyMatrix4(camera.matrixWorldInverse).z < depth - 0.001
        ) {
          // The native ice topper is part of its own depth-writing batch.
          if (!(
            name === 'top' &&
            topper === 'snowflake' &&
            id === 'crystal' &&
            hit.instanceId !== undefined &&
            hit.instanceId < (tree.nativeTopCount ?? 0)
          ))
            continue
        }
        return name
      }
      if (settings.trail && !reduced && !mask?.blocks(x, y)) return 'dust'
    },
    trigger: engine.trigger,
    move(x: number, y: number) {
      if (!enabled || !batch || !settings.trail || reduced) return
      if (x < 0 || y < 0 || x > w || y > h || mask?.blocks(x, y)) {
        previous = false
        return
      }
      if (previous && !mask?.blocks(x, y, px, py)) {
        const dx = x - px,
          dy = y - py
        const n = Math.min(
          Math.floor(credit),
          Math.ceil(Math.hypot(dx, dy) / 6),
        )
        credit -= n
        for (let i = 1; i <= n; i++)
          batch.pool.emit(
            px + (dx * i) / n,
            py + (dy * i) / n,
            Math.random() * 42 - 21,
            Math.random() * 36 - 22,
            7 + Math.random() * 13,
            reserve,
          )
      }
      previous = true
      px = x
      py = y
    },
    leave() {
      previous = false
    },
    cancel,
    reset() {
      cancel()
      engine.reset()
    },
    dispose() {
      cancel()
      mask?.dispose()
      engine.dispose()
      batch?.dispose()
      for (const { sprite } of anchors.values())
        if (sprite) {
          sprite.removeFromParent()
          sprite.material.map?.dispose()
          sprite.material.dispose()
        }
      anchors.clear()
    },
  }
}
