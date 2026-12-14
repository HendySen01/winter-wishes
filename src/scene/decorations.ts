import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  Curve,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  Path,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { treeHeight } from './config'
import { canopyRadius, ribbonPosition, seededRandom } from './treeGeometry'
import ornamentVertex from './shaders/ornament.vert?raw'
import ornamentFragment from './shaders/ornament.frag?raw'
import glowVertex from './shaders/glow.vert?raw'
import glowFragment from './shaders/glow.frag?raw'
import ribbonFragment from './shaders/ribbon.frag?raw'
import ribbonVertex from './shaders/ribbon.vert?raw'
import starFragment from './shaders/star.frag?raw'

class Spiral extends Curve<Vector3> {
  constructor() {
    super()
  }

  override getPoint(t: number, target = new Vector3()) {
    return ribbonPosition(t, target)
  }

  // The tube UV and particle reveal both follow the same spiral parameter.
  override getPointAt(t: number, target?: Vector3) {
    return this.getPoint(t, target)
  }

  override getTangentAt(t: number, target?: Vector3) {
    return this.getTangent(t, target)
  }
}

export function createRibbon() {
  const ribbon = new Group()
  const path = new Spiral()
  const reveal = { value: 0 }
  const time = { value: 0 }
  const appearance = {
    spread: { value: 0 },
    rhythm: { value: 0 },
    uTint: { value: new Color() },
    uTintMix: { value: 0 },
    uBrightness: { value: 1 },
    uWidth: { value: 1 },
  }
  for (const [radius, opacity] of [
    [0.038, 0.15],
    [0.0095, 0.69],
  ]) {
    const segments = 400
    const sides = 6
    const geometry = new TubeGeometry(path, segments, radius, sides, false)
    const centers = new Float32Array(geometry.attributes.position.count * 3)
    const center = new Vector3()
    for (let i = 0; i <= segments; i++) {
      path.getPoint(i / segments, center)
      for (let j = 0; j <= sides; j++) {
        center.toArray(centers, (i * (sides + 1) + j) * 3)
      }
    }
    geometry.setAttribute('aTubeCenter', new BufferAttribute(centers, 3))
    const material = new ShaderMaterial({
      vertexShader: ribbonVertex,
      fragmentShader: ribbonFragment,
      uniforms: {
        uReveal: reveal,
        uTime: time,
        uOpacity: { value: opacity },
        ...appearance,
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    })
    ribbon.add(new Mesh(geometry, material))
  }
  return { ribbon, reveal, time, appearance }
}

export function createOrnaments() {
  const random = seededRandom(2424)
  const reveal = { value: 0 }
  const appearance = { uTint: { value: new Color() }, uTintMix: { value: 0 } }
  const material = new ShaderMaterial({
    vertexShader: ornamentVertex,
    fragmentShader: ornamentFragment,
    uniforms: { uReveal: reveal, ...appearance },
  })
  const count = 25
  const mesh = new InstancedMesh(new SphereGeometry(1, 14, 10), material, count)
  const dummy = new Object3D()
  const colors = ['#9c454e', '#deb0ad', '#e8c593', '#b56167', '#efd6b5']
  for (let i = 0; i < count; i++) {
    const t = (i + random() * 0.8) / count
    const y = 0.56 + t * 3.52
    const radius = canopyRadius(y) * (0.79 + 0.21 * random())
    const angle = i * 2.39996 + random() * 0.33
    dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    dummy.scale.setScalar((0.053 + random() * 0.055) * (1 - t * 0.38))
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(
      i,
      new Color(colors[i % colors.length]).convertLinearToSRGB(),
    )
  }
  return { mesh, reveal, appearance }
}

export function createStar(bevelSegments: number) {
  const root = new Group()
  root.position.y = treeHeight + 0.19
  const shape = new Shape()
  const opening = new Path()
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? 0.114 : 0.262
    const x = Math.cos(angle) * r
    const y = Math.sin(angle) * r
    if (i === 0) {
      shape.moveTo(x, y)
      opening.moveTo(x * 0.79, y * 0.79)
    } else {
      shape.lineTo(x, y)
      opening.lineTo(x * 0.79, y * 0.79)
    }
  }
  shape.closePath()
  opening.closePath()
  shape.holes.push(opening)
  const intensity = { value: 0 }
  const appearance = { uTint: { value: new Color() }, uTintMix: { value: 0 } }
  const mesh = new Mesh(
    new ExtrudeGeometry(shape, {
      depth: 0.023,
      bevelEnabled: true,
      bevelSegments,
      bevelSize: 0.004,
      bevelThickness: 0.007,
    }),
    new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: starFragment,
      uniforms: { uIntensity: intensity, ...appearance },
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
    }),
  )
  root.add(mesh)
  const glow = new Mesh(
    new PlaneGeometry(2.1, 2.1),
    new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      uniforms: { uIntensity: intensity, ...appearance },
      depthWrite: false,
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
    }),
  )
  root.add(glow)
  return {
    root,
    appearance,
    framing: { y: root.position.y + 0.29, radius: 0.3 },
    update(
      reveal: number,
      yaw: number,
      time: number,
      camera: { quaternion: Object3D['quaternion'] },
    ) {
      root.visible = reveal > 0
      intensity.value = reveal * (0.82 + 0.065 * Math.sin(time * 1.7))
      root.scale.setScalar(0.7 + reveal * 0.3)
      root.rotation.y = -yaw
      glow.quaternion.copy(camera.quaternion)
      mesh.rotation.y = 0.16 * Math.sin(time * 0.6)
    },
  }
}
