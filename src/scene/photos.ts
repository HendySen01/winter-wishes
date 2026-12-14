import {
  BoxGeometry,
  Euler,
  Group,
  Mesh,
  Raycaster,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three'
import type { Intersection, Object3D, PerspectiveCamera, Texture } from 'three'
import type { Photo } from '../memories/model'
import { smoothStep } from './config'
import { canopyRadius } from './treeGeometry'
import type { Ring } from './framing'
import { stardust } from '../art/templates'
import type { FormationTimeline } from '../art/templates'

const goldenAngle = Math.PI * (3 - Math.sqrt(5))
const slots = [2.17, 1.04, 3.23, 1.57, 2.72, 0.81, 3.55, 1.9]

export function layoutPhotos(
  input: readonly Photo[],
  ornaments: readonly Vector3[] = [],
  radius = canopyRadius,
) {
  const photos = [...input].sort(
    (a, b) =>
      (a.mountOrder ?? a.order) - (b.mountOrder ?? b.order) ||
      a.id.localeCompare(b.id),
  )
  const size = Math.max(0.55, 0.8 - Math.max(0, photos.length - 3) * 0.0147)
  const mounts: {
    id: string
    position: Vector3
    angle: number
    width: number
    height: number
    tilt: number
  }[] = []
  for (const [index, photo] of photos.entries()) {
    const ratio = Math.min(
      1.28,
      Math.max(0.76, photo.asset.width / photo.asset.height),
    )
    const scale = size * (photo.displayScale ?? photo.mount?.scale ?? 1)
    const width = scale * Math.sqrt(ratio)
    const height = scale / Math.sqrt(ratio) + 0.075
    const idealHeight = photo.mount?.height ?? slots[index % slots.length]
    const idealAngle = photo.mount?.angle ?? 1.54 + index * goldenAngle
    const radiusAt = (y: number) => radius(y - height * 0.34) + 0.14
    const positionAt = (y: number, angle: number) =>
      new Vector3(
        Math.cos(angle) * radiusAt(y),
        y,
        Math.sin(angle) * radiusAt(y),
      )
    let angle = idealAngle
    let position = positionAt(idealHeight, angle)
    let best = Infinity
    for (const dy of [0, -0.23, 0.23, -0.46, 0.46]) {
      for (const da of [0, -0.31, 0.31, -0.62, 0.62, -0.93, 0.93]) {
        if (photo.mount && (dy || da)) continue
        const candidate = positionAt(
          Math.min(3.73, Math.max(0.74, idealHeight + dy)),
          idealAngle + da,
        )
        const crowding = mounts.reduce((penalty, mount) => {
          const spacing =
            (Math.hypot(width, height) +
              Math.hypot(mount.width, mount.height)) *
            0.465
          return (
            penalty +
            Math.max(0, spacing - candidate.distanceTo(mount.position)) ** 2 *
              32
          )
        }, 0)
        const interference = ornaments.reduce(
          (penalty, ball) =>
            penalty +
            Math.max(0, height * 0.44 + 0.13 - candidate.distanceTo(ball)) **
              2 *
              25,
          0,
        )
        const score = crowding + interference + dy ** 2 * 0.45 + da ** 2 * 0.13
        if (score < best) {
          best = score
          angle = idealAngle + da
          position = candidate
        }
      }
    }
    mounts.push({
      id: photo.id,
      position,
      angle,
      width,
      height,
      tilt: Math.sin(index * 3.7 + 0.8) * 0.135,
    })
  }
  return mounts
}

const vertexShader = /* glsl */ `
  varying vec2 paperUV;
  varying vec3 face;
  void main() {
    paperUV = uv;
    face = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D image;
  uniform vec2 crop;
  uniform float ready;
  uniform float hovered;
  varying vec2 paperUV;
  varying vec3 face;
  void main() {
    vec3 paper = vec3(.89, .82, .72);
    vec3 color = paper * (.88 + .12 * paperUV.y);
    if (face.z > .5) {
      vec2 aperture = (paperUV - vec2(.052, .145)) / vec2(.896, .804);
      vec2 margin = min(aperture, 1. - aperture);
      if (min(margin.x, margin.y) >= 0.) {
        vec4 photo = texture2D(image, .5 + (aperture - .5) * crop);
        color = mix(vec3(.46, .41, .37), photo.rgb, photo.a * ready);
      } else {
        color = mix(color, vec3(1., .95, .84), hovered * .5);
        vec2 slot = (paperUV - vec2(.5, .973)) / vec2(.085, .012);
        color = mix(color, vec3(.61, .34, .12), 1. - smoothstep(.73, 1., length(slot)));
      }
    } else if (face.z < -.5) {
      color = mix(vec3(.036, .021, .017), vec3(.067, .038, .026), smoothstep(.05, .11, min(paperUV.x, 1. - paperUV.x)));
    } else {
      color = paper * .29;
    }
    gl_FragColor = vec4(color, 1.);
    // Both display and PNG targets store display-referred RGB.
    gl_FragColor = sRGBTransferOETF(gl_FragColor);
  }
`

export function createPhotoAnchors(
  layout: (photos: readonly Photo[]) => ReturnType<typeof layoutPhotos>,
  invalidate: () => void,
  textureEdge = 256,
  timeline: FormationTimeline['photos'] = stardust.timeline.formation.photos,
) {
  const group = new Group()
  group.name = 'photo-anchors'
  const geometry = new BoxGeometry(1, 1, 0.026)
  geometry.clearGroups()
  const loader = new TextureLoader()
  const cards = new Map<
    string,
    {
      mesh: Mesh<BoxGeometry, ShaderMaterial>
      uri: string
      mount: ReturnType<typeof layoutPhotos>[number]
      index: number
    }
  >()
  let hidden: string | undefined
  let hovered: string | undefined
  let signature = ''
  let frameRings: Ring[] = []

  function remove(id: string) {
    const card = cards.get(id)
    if (!card) return
    cards.delete(id)
    card.mesh.removeFromParent()
    card.mesh.material.uniforms.image.value.dispose()
    card.mesh.material.dispose()
  }

  function update(photos: readonly Photo[]) {
    const ordered = [...photos].sort(
      (a, b) =>
        (a.mountOrder ?? a.order) - (b.mountOrder ?? b.order) ||
        a.id.localeCompare(b.id),
    )
    const nextSignature = JSON.stringify(
      ordered.map(({ id, mount, displayScale, asset }) => [
        id,
        mount,
        displayScale,
        asset.width,
        asset.height,
        asset.thumbnail,
      ]),
    )
    if (nextSignature === signature) return
    signature = nextSignature
    const mounts = layout(ordered)
    frameRings = mounts.flatMap((mount) => {
      const angle = new Euler(
        -0.055,
        Math.PI / 2 - mount.angle,
        mount.tilt,
        'YXZ',
      )
      return [-0.5, 0.5].flatMap((x) =>
        [-0.5, 0.5].flatMap((y) =>
          [-0.013, 0.013].map((z) => {
            const point = new Vector3(x * mount.width, y * mount.height, z)
              .applyEuler(angle)
              .add(mount.position)
            return { y: point.y, radius: Math.hypot(point.x, point.z) }
          }),
        ),
      )
    })
    const ids = new Set(ordered.map((photo) => photo.id))
    for (const id of cards.keys()) if (!ids.has(id)) remove(id)
    for (const [index, photo] of ordered.entries()) {
      const mount = mounts[index]
      const uri = photo.asset.thumbnail
      let card = cards.get(photo.id)
      if (card?.uri !== uri) {
        remove(photo.id)
        const material = new ShaderMaterial({
          vertexShader,
          fragmentShader,
          uniforms: {
            image: { value: null },
            ready: { value: 0 },
            crop: { value: new Vector2() },
            hovered: { value: 0 },
          },
          toneMapped: false,
        })
        const mesh = new Mesh(geometry, material)
        mesh.name = photo.id
        mesh.visible = false
        group.add(mesh)
        card = { mesh, uri, mount, index }
        cards.set(photo.id, card)
        material.uniforms.image.value = loader.load(uri, (texture) => {
          if (cards.get(photo.id)?.mesh !== mesh) return
          const image = texture.image as HTMLImageElement | undefined
          if (image && Math.max(image.width, image.height) > textureEdge) {
            const ratio = textureEdge / Math.max(image.width, image.height)
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(1, Math.round(image.width * ratio))
            canvas.height = Math.max(1, Math.round(image.height * ratio))
            const context = canvas.getContext('2d')
            if (context) {
              context.drawImage(image, 0, 0, canvas.width, canvas.height)
              const resized: Texture = texture
              resized.image = canvas
            }
          }
          material.uniforms.ready.value = 1
          texture.colorSpace = SRGBColorSpace
          invalidate()
        })
        material.uniforms.image.value.colorSpace = SRGBColorSpace
      }
      card.mount = mount
      card.index = index
      const aspect = photo.asset.width / photo.asset.height
      const aperture = (mount.width * 0.896) / (mount.height * 0.804)
      card.mesh.material.uniforms.crop.value.set(
        Math.min(1, aperture / aspect),
        Math.min(1, aspect / aperture),
      )
      card.mesh.rotation.set(
        -0.055,
        Math.PI / 2 - mount.angle,
        mount.tilt,
        'YXZ',
      )
    }
  }

  function animate(elapsed: number, spread = 0) {
    for (const [id, { mesh, mount, index }] of cards) {
      const start =
        timeline[0] + (index / Math.max(1, cards.size - 1)) * timeline[1]
      const phase =
        smoothStep(start, start + timeline[2], elapsed) *
        (1 - smoothStep(0, 0.34, spread))
      mesh.visible = id !== hidden && phase > 0.01
      mesh.position.copy(mount.position)
      mesh.position.y += (1 - phase) * 0.16
      mesh.scale.set(mount.width * phase, mount.height * phase, phase)
    }
  }

  const ray = new Raycaster()
  const pointer = new Vector2()
  function hits(
    camera: PerspectiveCamera,
    x: number,
    y: number,
    blockers: Object3D[],
    includeWhenEmpty = false,
  ) {
    pointer.set(x, y)
    ray.setFromCamera(pointer, camera)
    const meshes: Object3D[] = Array.from(
      cards.values(),
      ({ mesh }) => mesh,
    ).filter((mesh) => mesh.visible)
    const matches = ray.intersectObjects(meshes, false)
    if ((!matches.length && !includeWhenEmpty) || !blockers.length)
      return matches
    return [...matches, ...ray.intersectObjects(blockers, false)].sort(
      (a, b) => a.distance - b.distance,
    )
  }

  function validHit(hit: Intersection | undefined) {
    if (hit?.face && hit.face.normal.z > 0.9 && cards.has(hit.object.name))
      return hit.object.name
  }

  return {
    group,
    ready: () =>
      Array.from(cards.values()).every(
        ({ mesh }) => mesh.material.uniforms.ready.value === 1,
      ),
    get frameRings() {
      return frameRings
    },
    update,
    animate,
    hover(id: string | undefined) {
      if (id === hovered) return
      const old = hovered ? cards.get(hovered) : undefined
      const next = id ? cards.get(id) : undefined
      if (old) old.mesh.material.uniforms.hovered.value = 0
      if (next) next.mesh.material.uniforms.hovered.value = 1
      hovered = id
    },
    hide(id: string | undefined) {
      hidden = id
    },
    obstruction(
      camera: PerspectiveCamera,
      x: number,
      y: number,
      blockers: Object3D[],
    ) {
      return hits(camera, x, y, blockers, true)[0]
    },
    pick(
      camera: PerspectiveCamera,
      x: number,
      y: number,
      blockers: Object3D[],
    ) {
      return validHit(hits(camera, x, y, blockers)[0])
    },
    project(
      id: string,
      camera: PerspectiveCamera,
      bounds: DOMRect,
      blockers: Object3D[],
    ) {
      const card = cards.get(id)
      if (!card || card.mesh.scale.x < card.mount.width * 0.2) return
      const { mesh } = card
      mesh.updateWorldMatrix(true, false)
      const normal = new Vector3(0, 0, 1).transformDirection(mesh.matrixWorld)
      const center = mesh.getWorldPosition(new Vector3())
      if (normal.dot(camera.position.clone().sub(center).normalize()) < 0.24)
        return
      const projected = center.clone().project(camera)
      const occluder = hits(camera, projected.x, projected.y, blockers, true)[0]
      if (
        occluder &&
        occluder.object !== mesh &&
        occluder.distance < camera.position.distanceTo(center) - 0.04
      )
        return
      const corners = [
        [-0.5, -0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [0.5, 0.5],
      ].map(([x, y]) =>
        mesh.localToWorld(new Vector3(x, y, 0.013)).project(camera),
      )
      const left =
        bounds.left +
        ((Math.min(...corners.map(({ x }) => x)) + 1) * bounds.width) / 2
      const right =
        bounds.left +
        ((Math.max(...corners.map(({ x }) => x)) + 1) * bounds.width) / 2
      const top =
        bounds.top +
        ((1 - Math.max(...corners.map(({ y }) => y))) * bounds.height) / 2
      const bottom =
        bounds.top +
        ((1 - Math.min(...corners.map(({ y }) => y))) * bounds.height) / 2
      if (
        right <= bounds.left ||
        left >= bounds.right ||
        bottom <= bounds.top ||
        top >= bounds.bottom
      )
        return
      return new DOMRect(left, top, right - left, bottom - top)
    },
    dispose() {
      for (const id of cards.keys()) remove(id)
      geometry.dispose()
    },
  }
}
