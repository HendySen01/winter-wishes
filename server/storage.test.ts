import { it, expect, vi, afterEach } from 'vitest'
import { get, put, del } from '@vercel/blob'
import { storage } from './storage'

vi.mock('@vercel/blob', () => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }))
afterEach(() => {
  vi.unstubAllEnvs()
})
it('requires opt-in and only uses private server operations', async () => {
  vi.stubEnv('WISH_MEDIA_DIR', undefined)
  vi.stubEnv('WISH_MEDIA_STORE', undefined)
  expect(() => storage()).toThrow()
  vi.stubEnv('WISH_MEDIA_STORE', 'private-blob')
  const objects = storage()
  const path = 'winter-wishes/test'
  const bytes = Buffer.from('abcdef')
  await objects.write('test', bytes)
  expect(put).toHaveBeenCalledWith(
    path,
    bytes,
    expect.objectContaining({
      access: 'private',
      allowOverwrite: false,
      addRandomSuffix: false,
    }),
  )
  const reply = (body: string, range?: string) => ({
    statusCode: 200 as const,
    blob: {
      url: '',
      downloadUrl: '',
      pathname: path,
      contentDisposition: '',
      cacheControl: '',
      uploadedAt: new Date(),
      etag: 'test',
      contentType: 'application/octet-stream',
      size: body.length,
    },
    stream: new Response(body).body!,
    headers: new Headers(range ? { 'Content-Range': range } : {}),
  })
  vi.mocked(get)
    .mockResolvedValueOnce(reply('cd', 'bytes 2-3/6'))
    .mockResolvedValueOnce(reply('abcdef'))
    .mockResolvedValueOnce(null)
  for (let i = 0; i < 2; i++)
    expect((await objects.read('test', { start: 2, end: 3 })).toString()).toBe(
      'cd',
    )
  expect(get).toHaveBeenCalledWith(path, {
    access: 'private',
    useCache: false,
    headers: { Range: 'bytes=2-3' },
  })
  await expect(objects.read('test')).rejects.toThrow()
  await objects.remove('test')
  expect(del).toHaveBeenCalledWith(path)
})
