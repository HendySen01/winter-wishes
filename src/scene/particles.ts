import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three'
import { ribbonPosition, sampleNeedle, seededRandom } from './treeGeometry'
import vertexShader from './shaders/particles.vert?raw'
import fragmentShader from './shaders/particles.frag?raw'
import type { SceneQuality } from './config'

const tau = Math.PI * 2
const colors = [
  '#e06250',
  '#f78c69',
  '#ffb990',
  '#ffd6a8',
  '#fff2d7',
  '#ffa4a4',
]
const palette = colors.map((hex) => new Color(hex).convertLinearToSRGB())

export function createParticles(
  kind: 'tree' | 'snow' | 'dust' | 'ribbon',
  quality: SceneQuality,
) {
  const settings = {
    tree: { count: quality.needles, mode: 0, seed: 1201 },
    snow: { count: quality.snow, mode: 1, seed: 1224 },
    dust: { count: quality.dust, mode: 2, seed: 1225 },
    ribbon: { count: quality.ribbon, mode: 3, seed: 1226 },
  }[kind]
  const { count, mode } = settings
  const random = seededRandom(settings.seed)
  const positions = new Float32Array(count * 3)
  const starts = new Float32Array(count * 3)
  const pigments = new Float32Array(count * 3)
  const details = new Float32Array(count * 4)
  const point = new Vector3()
  let color: Color
  let size: number
  let alpha: number

  for (let i = 0; i < count; i++) {
    const chance = random()
    let offset = random()
    if (kind === 'tree') {
      sampleNeedle(random, point)
      const startAngle = random() * tau
      const startRadius = 0.8 + Math.pow(random(), 0.7) * 6.2
      starts.set(
        [
          Math.cos(startAngle) * startRadius,
          -0.6 + random() * 6.7,
          Math.sin(startAngle) * startRadius,
        ],
        i * 3,
      )
      color =
        palette[
          chance < 0.12
            ? 0
            : chance < 0.36
              ? 1
              : chance < 0.69
                ? 2
                : chance < 0.86
                  ? 3
                  : chance < 0.96
                    ? 5
                    : 4
        ]
      size = chance > 0.951 ? 2.75 + random() * 2.25 : 1.15 + random() * 1.55
      alpha = 0.45 + Math.pow(random(), 0.59) * 0.5
    } else if (kind === 'snow') {
      const near = chance < 0.085
      const z = near ? 2.6 + random() * 3.4 : -9 + random() * 11
      point.set((random() - 0.5) * 18, random() * 10 - 2, z)
      color = palette[chance > 0.3 ? 4 : 3]
      size = near ? 5.4 + random() * 5.8 : 0.8 + random() * 2.6
      alpha = near ? 0.13 + random() * 0.16 : 0.17 + random() * 0.39
    } else if (kind === 'dust') {
      const ring = chance < 0.67
      const radius = ring
        ? (chance < 0.36 ? 2.4 : 3.43) +
          (random() - 0.5) * (0.12 + random() * 0.44)
        : 0.25 + Math.pow(random(), 0.62) * 5.3
      const angle = random() * tau
      point.set(
        Math.cos(angle) * radius,
        -0.12 + random() * (ring ? 0.1 : 0.22),
        Math.sin(angle) * radius,
      )
      color = palette[chance < 0.6 ? 1 : 3]
      size = 0.95 + Math.pow(random(), 2.8) * 2.45
      alpha = (ring ? 0.37 : 0.22) + random() * 0.32
    } else {
      offset = i / count
      ribbonPosition(offset, point)
      const spread = chance > 0.86 ? 0.13 : 0.045
      point.x += (random() - 0.5) * spread * 2
      point.y += (random() - 0.5) * spread * 1.3
      point.z += (random() - 0.5) * spread * 2
      color = palette[chance > 0.88 ? 4 : 3]
      size = 1.05 + Math.pow(random(), 2.5) * 2.1
      alpha = 0.25 + random() * 0.36
    }

    positions.set([point.x, point.y, point.z], i * 3)
    pigments.set([color.r, color.g, color.b], i * 3)
    details.set([size, random() * tau, alpha, offset], i * 4)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aStart', new BufferAttribute(starts, 3))
  geometry.setAttribute('aColor', new BufferAttribute(pigments, 3))
  geometry.setAttribute('aDetail', new BufferAttribute(details, 4))

  const uniforms = {
    uTime: { value: 0 },
    uFormation: { value: 0 },
    uReveal: { value: 0 },
    uPixelRatio: { value: 1 },
    uMotion: { value: 1 },
    uMode: { value: mode },
  }
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  return { points, uniforms }
}
