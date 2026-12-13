import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
import { ringsFor } from './framing'
import { seededRandom } from './treeGeometry'

const tau = 2 * Math.PI
const up = new Vector3(0, 1, 0)
export const flakeY = 5.02
export function iceRadius(y: number) {
  return (
    0.08 + 1.91 * Math.pow(Math.min(1, Math.max(0, (4.62 - y) / 4.24)), 1.04)
  )
}

// Separate triangles keep a sharp normal at every cut. The two girdles
// have different radii and a small twist, so the long faces split the light.
function cutStone() {
  const vertices: number[] = []
  const corners = [0, 0, 0, 0, 1, 0]
  function ring(i: number, upper: boolean) {
    const a = (i * tau) / 5 + (upper ? 0.21 : 0)
    const r = upper ? 0.76 : 1
    return [Math.cos(a) * r, upper ? 0.73 : 0.22, Math.sin(a) * r]
  }
  for (let i = 0; i < 5; i++) {
    const a = ring(i, false),
      b = ring(i + 1, false),
      c = ring(i, true),
      d = ring(i + 1, true)
    corners.push(...a, ...c)
    vertices.push(0, 0, 0, ...a, ...b)
    vertices.push(...a, ...c, ...b, ...b, ...c, ...d)
    vertices.push(...d, ...c, 0, 1, 0)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3))
  g.computeVertexNormals()
  return {
    geometry: g,
    corners: new BufferAttribute(new Float32Array(corners), 3),
  }
}

export function iceGeometry(
  count: number,
  mode: 'full' | 'branches' | 'flake' = 'full',
) {
  const { geometry, corners } = cutStone()
  const random = seededRandom(2176)
  const matrices: Matrix4[] = []
  const traits: number[] = []
  const tips: number[] = []
  function shard(
    from: Vector3,
    to: Vector3,
    width: number,
    light: number,
    flake = false,
  ) {
    const axis = to.clone().sub(from)
    const scale = new Vector3(
      width,
      axis.length(),
      width * (0.48 + random() * 0.6),
    )
    const q = new Quaternion().setFromUnitVectors(up, axis.normalize())
    q.multiply(new Quaternion().setFromAxisAngle(up, random() * tau))
    matrices.push(new Matrix4().compose(from, q, scale))
    traits.push(random(), random(), light, flake ? 1 : 0)
  }
  // Two intersecting six-armed snowflakes with forked tips and a central gem.
  const hub = new Vector3(0, flakeY, 0)
  for (const angle of [0, Math.PI / 2]) {
    for (let i = 0; i < 6; i++) {
      if (angle && i % 3 === 0) continue
      const spoke = (t: number, r: number) =>
        new Vector3(Math.sin(t) * r, Math.cos(t) * r, 0)
          .applyAxisAngle(up, angle)
          .add(hub)
      const a = (i * tau) / 6
      shard(hub, spoke(a, i % 3 === 0 ? 0.49 : 0.425), 0.049, 1, true)
      for (const side of [-1, 1])
        shard(spoke(a, 0.19), spoke(a + side * 0.35, 0.34), 0.027, 1, true)
    }
  }
  shard(
    hub.clone().addScaledVector(up, -0.2),
    hub.clone().addScaledVector(up, 0.2),
    0.139,
    1,
    true,
  )
  const flakeCount = matrices.length
  // Consume the same random sequence even when the crown is bare.
  if (mode === 'branches') {
    matrices.length = 0
    traits.length = 0
  }
  const topperCount = matrices.length
  const target =
    mode === 'flake' ? flakeCount : count - flakeCount + topperCount

  const boughs =
    mode === 'flake'
      ? []
      : [
          0.38, 0.79, 1.25, 1.73, 2.16, 2.59, 3, 3.38, 3.74, 4.05, 4.31, 4.49,
        ].flatMap((y, i) => {
          const n = 14 - i
          return Array.from({ length: n }, (_, j) => {
            const a = ((j + random() * 0.48) * tau) / n + i * 2.4
            const end = y + (random() - 0.5) * (0.27 - i * 0.015)
            const radius = iceRadius(end) * (0.78 + random() * 0.21)
            const fall = Math.min(
              4.61 - end,
              0.26 + radius * (0.2 + random() * 0.23),
            )
            const curve = random() * 0.38 - 0.19
            const at = (t: number, side = 0, rise = 0) => {
              const theta = a + curve * t
              const r = radius * t
              return new Vector3(
                Math.cos(theta) * r - Math.sin(theta) * side,
                end +
                  fall * ((1 - t) ** 2 - 0.09 * Math.sin(Math.PI * t)) +
                  rise,
                Math.sin(theta) * r + Math.cos(theta) * side,
              )
            }
            shard(at(0), at(0.68), 0.032 + radius * 0.032, 0.12)
            const tip = at(1)
            shard(at(0.54), tip, 0.019 + radius * 0.02, 0.8)
            tips.push(tip.x, tip.y, tip.z)
            return { radius, at }
          })
        })
  // Interleave layers so lower density and cheaper tiers retain every bough.
  // The same instance always has the same transform, seed and flight.
  while (matrices.length < target) {
    const index = matrices.length - topperCount - 2 * boughs.length
    const pass = Math.floor(index / boughs.length)
    const fork = pass < 6
    const { radius, at } = boughs[(index * 37) % boughs.length]
    const side = fork ? ((index + pass) % 2 ? 1 : -1) : random() < 0.5 ? -1 : 1
    const start = fork
      ? [0.54, 0.68, 0.32, 0.46, 0.74, 0.23][pass] + random() * 0.15
      : 0.07 + random() * 0.76
    const size = Math.min(1, radius * 0.7 + 0.21)
    const reach =
      (fork ? 0.23 + 0.22 * random() : 0.14 + 0.27 * random()) * size
    const spread = side * reach * ((fork ? 0.54 : 0.28) + random() * 0.86)
    const upturn = random() < 0.12 ? -0.67 : random() * 1.35
    const from = at(start)
    const end = at(
      Math.min(0.98, start + reach / radius),
      spread,
      reach * upturn,
    )
    const length = from.distanceTo(end)
    const width = Math.min(
      0.079,
      length * ((fork ? 0.088 : 0.052) + 0.145 * random() ** 2),
    )
    const radial = Math.hypot(end.x, end.z)
    const limit = iceRadius(end.y)
    if (radial > limit) {
      end.x *= limit / radial
      end.z *= limit / radial
    }
    shard(from, end, width, 0.23 + 0.72 * start)
  }
  geometry.setAttribute(
    'traits',
    new InstancedBufferAttribute(new Float32Array(traits), 4),
  )
  // The envelope only needs the twelve distinct corners, not all sixty face vertices.
  const all = new Float32Array(corners.count * matrices.length * 3)
  const v = new Vector3()
  matrices.forEach((m, i) => {
    for (let j = 0; j < corners.count; j++)
      v.fromBufferAttribute(corners, j)
        .applyMatrix4(m)
        .toArray(all, (i * corners.count + j) * 3)
  })
  const rings = ringsFor(new BufferAttribute(all, 3), 0.018)
  return { geometry, matrices, topperCount, rings, tips }
}

export function frostLights(tips: number[], glints: number, ribbon: number) {
  const random = seededRandom(913)
  const positions = [0, flakeY, 0]
  const detail = [0, -1]
  for (let i = 0; i < glints; i++) {
    const offset = ((i * 37) % (tips.length / 3)) * 3
    positions.push(tips[offset], tips[offset + 1], tips[offset + 2])
    detail.push(random(), -2)
  }
  for (let i = 0; i < ribbon; i++) {
    const t = 1 - (1 - i / ribbon) ** 0.72
    const a = t * tau * 3.18 + 0.4
    const y =
      0.3 +
      4.2 * t +
      0.04 * Math.sin(a * 2 + (i % 2) * Math.PI) +
      (random() - 0.5) * 0.045
    const r = iceRadius(y) + 0.075
    positions.push(Math.cos(a) * r, y, Math.sin(a) * r)
    detail.push(random(), t)
  }
  const g = new BufferGeometry()
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(positions), 3),
  )
  g.setAttribute('detail', new BufferAttribute(new Float32Array(detail), 2))
  return g
}
