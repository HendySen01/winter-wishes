import { get, put, del } from '@vercel/blob'
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'

export function storage() {
  const directory = process.env.WISH_MEDIA_DIR
  if (directory) {
    const location = relative(process.cwd(), directory)
    if (
      !(location.startsWith('..' + sep) || isAbsolute(location)) ||
      process.env.VERCEL ||
      !isAbsolute(directory) ||
      !process.env.BETTER_AUTH_URL?.startsWith('http://127.0.0.1:')
    )
      throw Error('Local preview only')
    return {
      async write(key: string, data: Buffer) {
        await mkdir(directory, { recursive: true, mode: 0o700 })
        await writeFile(join(directory, key), data, { flag: 'wx', mode: 0o600 })
      },
      read: async (key: string, slice?: { start: number; end: number }) => {
        const data = await readFile(join(directory, key))
        return slice ? data.subarray(slice.start, slice.end + 1) : data
      },
      remove: (key: string) => rm(join(directory, key), { force: true }),
    }
  }
  if (process.env.WISH_MEDIA_STORE !== 'private-blob')
    throw Error('Storage disabled')
  const path = (key: string) => 'winter-wishes/' + key
  return {
    async write(key: string, data: Buffer) {
      await put(path(key), data, {
        access: 'private',
        contentType: 'application/octet-stream',
        addRandomSuffix: false,
        allowOverwrite: false,
        cacheControlMaxAge: 60,
      })
    },
    async read(key: string, slice?: { start: number; end: number }) {
      const result = await get(path(key), {
        access: 'private',
        useCache: false,
        headers: slice
          ? { Range: 'bytes=' + slice.start + '-' + slice.end }
          : undefined,
      })
      if (!result?.stream) throw Error('Missing object')
      const data = Buffer.from(await new Response(result.stream).arrayBuffer())
      if (!slice) return data
      if (!result.headers.has('content-range'))
        return data.subarray(slice.start, slice.end + 1)
      if (
        !result.headers
          .get('content-range')
          ?.startsWith('bytes ' + slice.start + '-' + slice.end + '/')
      )
        throw Error('Invalid range')
      return data
    },
    async remove(key: string) {
      await del(path(key))
    },
  }
}
