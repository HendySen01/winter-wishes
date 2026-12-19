import sharp from 'sharp'
import { parseBuffer } from 'music-metadata'
import { audioSignature, audioMinutes } from '../src/music/resources.js'
import { imageDimensions } from '../src/memories/resources.js'
import { pixelMegapixels, viewerEdge } from '../src/memories/model.js'
import type { MediaKind } from '../src/draft/media.js'
const mime = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
}

export async function validateMedia(kind: MediaKind, data: Buffer) {
  try {
    if (kind === 'photo') {
      const header = new Uint8Array(data.subarray(0, 65536)).buffer
      const supported = ['image/jpeg', 'image/png', 'image/webp'].some(
        (type) => {
          const [w, h] = imageDimensions(header, type) ?? []
          return (
            w > 0 &&
            h > 0 &&
            w <= 16384 &&
            h <= 16384 &&
            w * h <= pixelMegapixels * 1e6
          )
        },
      )
      if (!supported) return
      const image = sharp(data, {
        limitInputPixels: pixelMegapixels * 1e6,
        failOn: 'warning',
      })
      if (((await image.metadata()).pages ?? 1) > 1) return
      const bytes = await image
        .rotate()
        .resize(viewerEdge, viewerEdge, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 90 })
        .toBuffer()
      return { bytes, mime: 'image/webp' }
    }
    const ext = audioSignature(data)
    if (!ext) return
    if (ext === 'wav' && data.readUInt32LE(4) + 8 !== data.length) return
    if (ext === 'ogg') {
      const last = data.lastIndexOf('OggS')
      if (last < 0 || !(data[last + 5] & 4)) return
      const start = last + 27
      const segments = data.subarray(start, start + data[last + 26])
      if (
        start + segments.length + segments.reduce((a, b) => a + b, 0) !==
        data.length
      )
        return
    }
    if (ext === 'm4a') {
      let offset = 0,
        payload = false
      while (offset < data.length) {
        const length = data.readUInt32BE(offset)
        if (length < 8 || offset + length > data.length) return
        if (
          data.toString('ascii', offset + 4, offset + 8) === 'mdat' &&
          length > 8
        )
          payload = true
        offset += length
      }
      if (!payload) return
    }
    const { format, quality } = await parseBuffer(
      data,
      { mimeType: mime[ext], size: data.length },
      { duration: true, skipCovers: true },
    )
    if (
      !format.hasAudio ||
      format.hasVideo ||
      !format.sampleRate ||
      !format.numberOfChannels ||
      !format.codec ||
      !(
        format.duration &&
        format.duration > 0 &&
        format.duration <= audioMinutes * 60
      ) ||
      quality.warnings.some((w) =>
        /truncated|exceeds|corrupt|invalid.*size/i.test(w.message),
      )
    )
      return
    if (ext === 'mp3' && !/layer 3|layer iii/i.test(format.codec)) return
    return { bytes: data, mime: mime[ext] }
  } catch {
    return
  }
}
