import { Group, Object3D, Quaternion, Vector3 } from 'three'

export interface PhotoAnchorConfig {
  id: string
  position: readonly [number, number, number]
  rotation?: readonly [number, number, number, number]
  width: number
  height: number
}

export function createPhotoAnchors(config: readonly PhotoAnchorConfig[] = []) {
  const group = new Group()
  group.name = 'photo-anchors'
  for (const entry of config) {
    const anchor = new Object3D()
    anchor.name = entry.id
    anchor.position.copy(new Vector3(...entry.position))
    if (entry.rotation)
      anchor.quaternion.copy(new Quaternion(...entry.rotation)).normalize()
    anchor.userData = { width: entry.width, height: entry.height }
    group.add(anchor)
  }
  return group
}
