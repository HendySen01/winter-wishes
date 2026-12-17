export const photoLimit = 20
export const thumbnailEdge = 256
export const viewerEdge = 1600
export const fileMegabytes = 15
export const pixelMegapixels = 24

export interface PhotoAsset {
  thumbnail: string
  viewer: string
  width: number
  height: number
}

export interface Photo {
  id: string
  order: number
  mountOrder?: number
  displayScale?: number
  source: 'sample' | 'local'
  asset: PhotoAsset
  title?: string
  caption?: string
  date?: string
  labelKey?: string
  mount?: {
    height: number
    angle: number
    scale?: number
  }
}

export function orderedPhotos(photos: readonly Photo[]) {
  return [...photos].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  )
}

export function adjacentPhoto(
  photos: readonly Photo[],
  id: string,
  step: number,
) {
  const index = photos.findIndex((photo) => photo.id === id)
  if (index < 0) return undefined
  return photos[(index + step + photos.length) % photos.length]
}

const samples = ['berries', 'chalet', 'cocoa', 'lantern', 'gifts', 'alpine']
export const samplePhotos: readonly Photo[] = samples.map((name, order) => ({
  id: `sample-${name}`,
  order,
  source: 'sample',
  labelKey: `photos.samples.${name}`,
  asset: {
    thumbnail: `${import.meta.env?.BASE_URL ?? '/'}memories/${name}-thumb.webp`,
    viewer: `${import.meta.env?.BASE_URL ?? '/'}memories/${name}.webp`,
    width: order === 1 || order === 3 ? 326 : 620,
    height: 410,
  },
}))
