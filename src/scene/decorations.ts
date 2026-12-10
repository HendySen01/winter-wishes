import {
  AdditiveBlending,
  Color,
  Curve,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { treeHeight } from './config'
import { ribbonPosition, seededRandom } from './treeGeometry'
import ornamentVertex from './shaders/ornament.vert?raw'
import ornamentFragment from './shaders/ornament.frag?raw'
import glowVertex from './shaders/glow.vert?raw'
import glowFragment from './shaders/glow.frag?raw'
import ribbonFragment from './shaders/ribbon.frag?raw'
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
  for (const [radius, opacity] of [
    [0.052, 0.095],
    [0.019, 0.25],
    [0.0075, 0.65],
  ]) {
    const material = new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: ribbonFragment,
      uniforms: { uReveal: reveal, uTime: time, uOpacity: { value: opacity } },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    })
    ribbon.add(
      new Mesh(new TubeGeometry(path, 400, radius, 5, false), material),
    )
  }
  return { ribbon, reveal, time }
}

export function createOrnaments() {
  const random = seededRandom(2424)
  const reveal = { value: 0 }
  const material = new ShaderMaterial({
    vertexShader: ornamentVertex,
    fragmentShader: ornamentFragment,
    uniforms: { uReveal: reveal },
  })
  const count = 25
  const mesh = new InstancedMesh(new SphereGeometry(1, 14, 10), material, count)
  const dummy = new Object3D()
  const colors = ['#ab242b', '#f8a898', '#ffcf79', '#c74747', '#ffd99f']
  for (let i = 0; i < count; i++) {
    const t = (i + random() * 0.8) / count
    const y = 0.56 + t * 3.52
    const radius = ((treeHeight - y) / treeHeight) * (1.94 + 0.32 * random())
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
  return { mesh, reveal }
}

export function createStar() {
  const root = new Group()
  root.position.y = treeHeight + 0.18
  const shape = new Shape()
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? 0.123 : 0.275
    const x = Math.cos(angle) * r
    const y = Math.sin(angle) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  const intensity = { value: 0 }
  const mesh = new Mesh(
    new ExtrudeGeometry(shape, {
      depth: 0.059,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.024,
      bevelThickness: 0.033,
    }),
    new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: starFragment,
      uniforms: { uIntensity: intensity },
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
      uniforms: { uIntensity: intensity },
      depthWrite: false,
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
    }),
  )
  root.add(glow)
  return { root, mesh, glow, intensity }
}
