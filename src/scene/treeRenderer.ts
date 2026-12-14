import type { Group, Object3D, PerspectiveCamera } from 'three'
import type { SceneSettings } from '../draft/model'
import type { Photo } from '../memories/model'
import type { formationAt } from './formation'
import type { Ring } from './framing'
import type { layoutPhotos } from './photos'

export interface TreeRenderer {
  launch?(x: number, y: number): void
  topperY?: number
  pulseTop?(intensity: number): void
  nativeTopCount?: number
  root: Group
  environment: Group
  rings: readonly Ring[]
  layoutPhotos(photos: readonly Photo[]): ReturnType<typeof layoutPhotos>
  settings: SceneSettings
  setSettings(settings: SceneSettings): void
  resize(dpr: number, height: number): void
  update(frame: {
    camera: PerspectiveCamera
    spread?: number
    driftTime?: number
    rhythm?: number
    yaw: number
    dt: number
    time: number
    reduced: boolean
    phases: ReturnType<typeof formationAt>
  }): void
  blockers(): Object3D[]
  dispose(): void
}
