import { BufferAttribute, BufferGeometry } from 'three'
import { seededRandom } from './treeGeometry'

const tau = 2 * Math.PI
export const heartCenter = 4.99
export function fanRadius(y: number) {
  return (
    0.07 + 1.87 * Math.pow(Math.min(1, Math.max(0, (4.66 - y) / 4.23)), 0.92)
  )
}

// Each whorl has an independent phase. A fan carries paired, curved sprays
// whose outer needles curl back up towards the light.
function buildFans() {
  const random = seededRandom(412)
  return [
    0.38, 0.74, 1.14, 1.57, 2, 2.42, 2.81, 3.18, 3.53, 3.85, 4.13, 4.37, 4.54,
  ].flatMap((base, i) => {
    const count = 15 - i
    return Array.from({ length: count }, (_, j) => {
      const tip = base + (random() - 0.5) * (0.23 - 0.011 * i)
      return {
        tip,
        angle: (tau * (j + random() * 0.5)) / count + i * 2.4,
        radius: fanRadius(tip) * (0.84 + random() * 0.24),
        drop: Math.min(4.7 - tip, 0.48 + random() * 0.45),
        bend: random() * 0.48 - 0.24,
      }
    })
  })
}

const fans = buildFans()

export type LightLayer = 'fan' | 'ribbon' | 'heart' | 'trail'
export function lightGeometry(layer: LightLayer, count: number) {
  const random = seededRandom(603 + layer.length)
  const positions = new Float32Array(count * 3)
  const details = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const phase = random() * tau,
      seed = random()
    let x: number, y: number, z: number
    let weight = random(),
      offset = random()
    if (layer === 'fan') {
      const f = fans[Math.floor(random() * fans.length)]
      const along = (1 + Math.floor(random() * 12)) / 13
      const spray = random()
      const u = along + (1 - along) * spray * 0.48
      const width = Math.sin(Math.PI * along) * spray
      const side = (random() < 0.5 ? -1 : 1) * width * 0.178 * f.radius
      const a = f.angle + u * f.bend
      const r = f.radius * u + (0.5 - random()) * 0.08
      x = Math.cos(a) * r - Math.sin(a) * side
      z = Math.sin(a) * r + Math.cos(a) * side
      y =
        f.tip +
        f.drop *
          ((1 - u) ** 1.55 - 0.13 * Math.sin(u * Math.PI) + 0.32 * width) +
        (random() - 0.5) * 0.078
      weight = u
    } else if (layer === 'ribbon') {
      offset = 1 - (1 - i / count) ** 0.636
      y = 0.28 + offset * 4.24
      const a = offset * tau * 3.65 + 0.35
      const strand =
        Math.sin(phase) * (0.019 + seed ** 4 * 0.125) +
        0.032 * Math.sin(offset * 49 + Math.PI * (i % 2))
      const r = fanRadius(y) + 0.08 + strand * 0.44
      x = Math.cos(a) * r
      z = Math.sin(a) * r
      y += strand
    } else if (layer === 'heart') {
      // Rounded shells with a dense rim and a translucent inner volume.
      const t = offset * tau
      const depth = (random() - 0.5) * (i % 4 === 0 ? 0.34 : 2)
      const s =
        (i % 4 === 0 ? 1 : 0.32 + 0.68 * Math.pow(random(), 0.31)) *
        Math.sqrt(1 - depth * depth)
      x = 0.414 * Math.sin(t) ** 3 * s
      y =
        heartCenter +
        0.025 *
          s *
          (13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t))
      z = 0.23 * depth
      weight = s
    } else {
      offset = i / count
      x = Math.cos(phase) * seed
      z = Math.sin(phase) * seed
      y = random() - 0.5
    }
    positions.set([x, y, z], i * 3)
    details.set([phase, seed, weight, offset], i * 4)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(positions, 3))
  g.setAttribute('detail', new BufferAttribute(details, 4))
  return g
}
