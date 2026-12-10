import { afterEach, describe, expect, it, vi } from 'vitest'
import { adjacentPhoto, orderedPhotos, samplePhotos } from './model'
import { createLocalPhotoResources, imageDimensions } from './resources'

function pngHeader(width: number, height: number) {
  const bytes = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 0, 0,
    0, 0, 0,
  ])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes.buffer
}

afterEach(() => vi.unstubAllGlobals())

describe('photo order and navigation', () => {
  it('preserves the original collection and wraps at both ends', () => {
    const reversed = [...samplePhotos].reverse()
    expect(orderedPhotos(reversed)).toEqual(samplePhotos)
    expect(reversed[0]).toEqual(samplePhotos.at(-1))
    expect(adjacentPhoto(samplePhotos, samplePhotos[0].id, -1)).toEqual(
      samplePhotos.at(-1),
    )
    expect(adjacentPhoto(samplePhotos, samplePhotos[5].id, 1)).toEqual(
      samplePhotos[0],
    )
    expect(
      adjacentPhoto(samplePhotos.slice(0, 1), samplePhotos[0].id, 1),
    ).toEqual(samplePhotos[0])
    expect(adjacentPhoto([], 'missing', 1)).toBeUndefined()
  })
})

describe('local image validation and resources', () => {
  it('reads valid headers and rejects spoofed or truncated headers', () => {
    expect(imageDimensions(pngHeader(1600, 900), 'image/png')).toEqual([
      1600, 900,
    ])
    expect(imageDimensions(pngHeader(1600, 900), 'image/jpeg')).toBeUndefined()
    expect(imageDimensions(new ArrayBuffer(12), 'image/webp')).toBeUndefined()
  })

  it('checks format, file size and pixel count before decoding', async () => {
    const resources = createLocalPhotoResources()
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    expect(
      await resources.prepare(
        new File(['not a photo'], 'fake.txt', { type: 'text/plain' }),
        0,
      ),
    ).toBe('format')
    expect(
      await resources.prepare(
        new File([new ArrayBuffer(16 * 1024 ** 2)], 'big.png', {
          type: 'image/png',
        }),
        0,
      ),
    ).toBe('size')
    expect(
      await resources.prepare(
        new File([pngHeader(5000, 5000)], 'big.png', { type: 'image/png' }),
        0,
      ),
    ).toBe('pixels')
    expect(
      await resources.prepare(
        new File(['broken'], 'broken.png', { type: 'image/png' }),
        0,
      ),
    ).toBe('decode')
    expect(decode).not.toHaveBeenCalled()
  })

  it('closes decoded images and revokes both URLs exactly once', async () => {
    const close = vi.fn()
    const drawImage = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 1800, height: 1200, close }),
    )
    const sizes: number[][] = []
    vi.stubGlobal('document', {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage }),
          toBlob(callback: (blob: Blob) => void) {
            sizes.push([this.width, this.height])
            callback(new Blob())
          },
        }
      },
    })
    const revokeObjectURL = vi.fn()
    const urls = {
      createObjectURL: vi
        .fn()
        .mockReturnValueOnce('blob:thumb')
        .mockReturnValueOnce('blob:viewer'),
      revokeObjectURL,
    } as unknown as typeof URL
    const resources = createLocalPhotoResources(urls)
    const photo = await resources.prepare(
      new File([pngHeader(1800, 1200)], 'image.png', { type: 'image/png' }),
      0,
    )
    if (typeof photo === 'string') throw new Error(photo)
    expect(sizes).toEqual([
      [256, 171],
      [1600, 1067],
    ])
    expect(close).toHaveBeenCalledOnce()
    resources.release(photo)
    resources.release(photo)
    resources.dispose()
    expect(revokeObjectURL.mock.calls).toEqual([
      ['blob:thumb'],
      ['blob:viewer'],
    ])
  })
})
