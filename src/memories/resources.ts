import {
  fileMegabytes,
  pixelMegapixels,
  thumbnailEdge,
  viewerEdge,
} from './model.js'
import type { Photo, PhotoAsset } from './model.js'

export type ImportIssue = 'format' | 'size' | 'pixels' | 'decode' | 'limit'
const formats: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

// Read the encoded dimensions before allocating a decoded bitmap.
export function imageDimensions(bytes: ArrayBuffer, type: string) {
  const data = new DataView(bytes)
  const tag = (offset: number, value: string) =>
    offset + value.length <= data.byteLength &&
    [...value].every(
      (char, i) => data.getUint8(offset + i) === char.charCodeAt(0),
    )

  if (
    type === 'image/png' &&
    data.byteLength >= 24 &&
    data.getUint32(0) === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(8) === 13 &&
    tag(12, 'IHDR')
  )
    return [data.getUint32(16), data.getUint32(20)]

  if (type === 'image/webp' && tag(0, 'RIFF') && tag(8, 'WEBP')) {
    if (data.byteLength >= 30 && tag(12, 'VP8X')) {
      const read24 = (at: number) =>
        data.getUint16(at, true) + data.getUint8(at + 2) * 65536
      return [1 + read24(24), 1 + read24(27)]
    }
    if (
      data.byteLength >= 25 &&
      tag(12, 'VP8L') &&
      data.getUint8(20) === 0x2f
    ) {
      const dimensions = data.getUint32(21, true)
      return [1 + (dimensions & 0x3fff), 1 + ((dimensions >>> 14) & 0x3fff)]
    }
    if (data.byteLength >= 30 && tag(12, 'VP8 ') && tag(23, '\x9d\x01\x2a')) {
      return [
        data.getUint16(26, true) & 0x3fff,
        data.getUint16(28, true) & 0x3fff,
      ]
    }
  }

  if (
    type === 'image/jpeg' &&
    data.byteLength > 3 &&
    data.getUint16(0) === 0xffd8
  ) {
    let offset = 2
    while (offset + 3 < data.byteLength && data.getUint8(offset++) === 0xff) {
      while (offset < data.byteLength && data.getUint8(offset) === 0xff)
        offset++
      if (offset + 2 >= data.byteLength) break
      const marker = data.getUint8(offset++)
      const length = data.getUint16(offset)
      if (length < 2 || offset + length > data.byteLength || marker === 0xda)
        break
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker) &&
        length >= 8
      )
        return [data.getUint16(offset + 5), data.getUint16(offset + 3)]
      offset += length
    }
  }
}

async function decodePhoto(file: File, url: typeof URL) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      })
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // Older WebKit can decode through an image element if bitmap creation fails.
    }
  }
  const image = new Image()
  const objectUrl = url.createObjectURL(file)
  function release() {
    image.removeAttribute('src')
    url.revokeObjectURL(objectUrl)
  }
  try {
    image.src = objectUrl
    await image.decode()
    return {
      image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release,
    }
  } catch (error) {
    release()
    throw error
  }
}

function resized(
  source: Awaited<ReturnType<typeof decodePhoto>>,
  edge: number,
) {
  const ratio = Math.min(1, edge / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * ratio))
  canvas.height = Math.max(1, Math.round(source.height * ratio))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source.image, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = canvas.height = 1
        if (blob) resolve(blob)
        else reject(new Error('Could not encode image'))
      },
      'image/webp',
      0.87,
    )
  })
}

export interface PhotoResources {
  prepare(file: File, order: number): Promise<Photo | ImportIssue>
  rekey(from: string, to: string): void
  release(photo: Photo): void
  dispose(): void
}

export function createLocalPhotoResources(url = URL): PhotoResources {
  const owned = new Map<string, PhotoAsset>()
  let disposed = false

  function release(asset: PhotoAsset) {
    url.revokeObjectURL(asset.thumbnail)
    url.revokeObjectURL(asset.viewer)
  }

  return {
    async prepare(file, order) {
      const type =
        file.type || formats[file.name.split('.').pop()?.toLowerCase() ?? '']
      if (!Object.values(formats).includes(type)) return 'format'
      if (file.size > fileMegabytes * 1024 ** 2) return 'size'
      try {
        const dimensions = imageDimensions(await file.arrayBuffer(), type)
        if (!dimensions?.[0] || !dimensions[1]) return 'decode'
        if (dimensions[0] * dimensions[1] > pixelMegapixels * 1e6)
          return 'pixels'
        if (disposed) return 'decode'
        const bitmap = await decodePhoto(file, url)
        try {
          if (disposed || !bitmap.width || !bitmap.height) return 'decode'
          if (bitmap.width * bitmap.height > pixelMegapixels * 1e6)
            return 'pixels'
          const thumbnail = await resized(bitmap, thumbnailEdge)
          const viewer = await resized(bitmap, viewerEdge)
          if (disposed) return 'decode'
          const id = Array.from(
            crypto.getRandomValues(new Uint32Array(4)),
            (part) => part.toString(16).padStart(8, '0'),
          ).join('')
          const thumbnailUrl = url.createObjectURL(thumbnail)
          try {
            const asset = {
              thumbnail: thumbnailUrl,
              viewer: url.createObjectURL(viewer),
              width: bitmap.width,
              height: bitmap.height,
            }
            owned.set(id, asset)
            return { id, order, source: 'local', asset }
          } catch (error) {
            url.revokeObjectURL(thumbnailUrl)
            throw error
          }
        } finally {
          bitmap.release()
        }
      } catch {
        return 'decode'
      }
    },
    rekey(from, to) {
      const asset = owned.get(from)
      if (asset) {
        owned.delete(from)
        owned.set(to, asset)
      }
    },
    release(photo) {
      const asset = owned.get(photo.id)
      if (!asset) return
      owned.delete(photo.id)
      release(asset)
    },
    dispose() {
      disposed = true
      for (const asset of owned.values()) release(asset)
      owned.clear()
    },
  }
}
