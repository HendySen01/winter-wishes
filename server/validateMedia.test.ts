import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { validateMedia } from './validateMedia'

it('decodes images, strips metadata and limits the stored edge', async () => {
  const png = await sharp({
    create: { width: 2200, height: 600, channels: 3, background: 'red' },
  })
    .withMetadata()
    .png()
    .toBuffer()
  const result = await validateMedia('photo', png)
  expect(result?.mime).toBe('image/webp')
  const metadata = await sharp(result!.bytes).metadata()
  expect(metadata.width).toBe(1600)
  expect(metadata.exif).toBeUndefined()
  expect(await validateMedia('photo', png.subarray(0, 100))).toBeUndefined()
})
it('rejects signatures alone, truncated audio and duration over 15 minutes', async () => {
  for (const fake of ['ID3', 'OggS', '....ftyp', 'RIFF....WAVE'])
    expect(await validateMedia('audio', Buffer.from(fake))).toBeUndefined()
  const wav = readFileSync('public/music/candle-piano.wav')
  expect((await validateMedia('audio', wav))?.mime).toBe('audio/wav')
  expect(await validateMedia('audio', wav.subarray(0, 128))).toBeUndefined()
  wav.writeUInt32LE(400, 24)
  wav.writeUInt32LE(800, 28)
  expect(await validateMedia('audio', wav)).toBeUndefined()
})
