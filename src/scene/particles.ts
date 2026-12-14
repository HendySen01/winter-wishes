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
import { treeHeight } from './config'
import vertexShader from './shaders/particles.vert?raw'
import fragmentShader from './shaders/particles.frag?raw'
import type { SceneQuality } from './config'

const tau = Math.PI * 2
const colors = [
  '#e2a875',
  '#f6ca98',
  '#ffdfb7',
  '#ffe9cb',
  '#fff5e7',
  '#f1b1bc',
]
const palette = colors.map((hex) => new Color(hex).convertLinearToSRGB())

export function createParticles(
  kind: 'tree' | 'snow' | 'dust' | 'ribbon',
  quality: Pick<SceneQuality, 'needles' | 'snow' | 'dust' | 'ribbon'>,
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
      const height = point.y / treeHeight
      size = chance > 0.959 ? 3.1 + random() * 2.3 : 1.42 + random() * 1.53
      alpha = (0.41 + random() * 0.49) * (1.04 - 0.32 * height * height)
    } else if (kind === 'snow') {
      const near = chance < 0.075
      const middle = chance < 0.49
      const z = near
        ? 4.4 + random() * 3.2
        : middle
          ? -1.5 + random() * 4.0
          : -10 + random() * 7.8
      point.set((random() - 0.5) * 25, random() * 13 - 3, z)
      color = palette[near || middle ? 4 : 3]
      size = near
        ? 9 + random() * 11
        : middle
          ? 2.3 + random() * 3.4
          : 1.3 + random() * 2.3
      alpha = near
        ? 0.08 + random() * 0.13
        : middle
          ? 0.2 + random() * 0.28
          : 0.13 + random() * 0.31
    } else if (kind === 'dust') {
      const angle = random() * tau
      const radius =
        0.22 + Math.pow(random(), 0.91) * (6.6 + 0.65 * Math.sin(angle * 3.0))
      const distanceFade = Math.exp(-radius * 0.2)
      point.set(
        Math.cos(angle) * radius,
        -0.26 + random() * (0.41 * distanceFade + 0.06),
        Math.sin(angle) * radius,
      )
      color = palette[chance < 0.6 ? 0 : 2]
      size = 1.3 + Math.pow(random(), 3.3) * 3.3
      alpha = (0.31 + random() * 0.39) * distanceFade
    } else {
      offset = i / count
      ribbonPosition(offset, point)
      const spread = chance > 0.86 ? 0.13 : 0.045
      point.x += (random() - 0.5) * spread * 2
      point.y += (random() - 0.5) * spread * 1.3
      point.z += (random() - 0.5) * spread * 2
      color = palette[chance > 0.82 ? 4 : 5]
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
    driftTime: { value: 0 },
    spread: { value: 0 },
    rhythm: { value: 0 },
    uTime: { value: 0 },
    uFormation: { value: 0 },
    uReveal: { value: 0 },
    uPixelRatio: { value: 1 },
    uMotion: { value: 1 },
    uMode: { value: mode },
    uBrightness: { value: 1 },
    uSize: { value: 1 },
    uTintMix: { value: 0 },
    uPrimary: { value: new Color() },
    uSecondary: { value: new Color() },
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
