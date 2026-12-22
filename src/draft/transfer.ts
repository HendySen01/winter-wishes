import type { Creator } from './cloud'
import { checkResponse, CloudError } from './client'
import { visitorRequest } from './visitor'
import { partSize, type MediaKind } from './media'

export interface LocalMedia {
  kind: MediaKind
  key: string
  url: string
}
export function transfer(
  creator: Creator | string,
  signal: AbortSignal,
  grant?: string,
) {
  async function send(
    op: string,
    body?: string | Blob,
    extra: Record<string, string> = {},
    inspect?: (response: Response) => void,
  ) {
    const guest = typeof creator === 'string'
    if (guest && op !== 'media') throw Error()
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal.aborted) throw Error()
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 60000)
    try {
      const response = guest
        ? await visitorRequest(creator, controller.signal, {
            op: 'sharedMedia',
            grant,
            key: extra['x-media-id'],
            range: extra.range,
          })
        : await fetch('/api/wishes?op=' + op, {
            method: body ? 'POST' : 'GET',
            cache: 'no-store',
            signal: controller.signal,
            redirect: 'error',
            credentials: 'same-origin',
            headers: {
              'x-wishes-session': creator.sessionId,
              'x-wishes-user': creator.id,
              'content-type':
                typeof body === 'string'
                  ? 'application/json'
                  : 'application/octet-stream',
              ...extra,
            },
            body,
          })
      if (!guest) await checkResponse(response)
      if (
        guest &&
        !/^(image|audio)\//i.test(response.headers.get('content-type') ?? '')
      )
        throw new CloudError('unexpected')
      inspect?.(response)
      return await response.blob()
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }
  return {
    async read(key: string) {
      const chunks: Blob[] = []
      let total = 1
      let mime = ''
      for (let offset = 0; offset < total; offset += partSize) {
        const chunk = await send(
          'media',
          undefined,
          {
            'x-media-id': key,
            range: 'bytes=' + offset + '-' + (offset + partSize - 1),
          },
          (response) => {
            if (!mime) {
              mime =
                response.headers
                  .get('content-type')
                  ?.split(';')[0]
                  .trim()
                  .toLowerCase() ?? ''
            }
            const value = response.headers.get('content-range')?.split('/')[1]
            total = Number(value)
            if (
              response.status !== 206 ||
              !Number.isInteger(total) ||
              total <= 0 ||
              total > 20 * 1024 ** 2
            )
              throw Error()
          },
        )
        if (chunk.size !== Math.min(total - offset, partSize)) throw Error()
        chunks.push(chunk)
      }
      return new Blob(chunks, { type: mime || chunks[0].type })
    },
    async upload(file: LocalMedia, progress: (value: number) => void) {
      const blob = await (await fetch(file.url, { signal })).blob()
      const start = await send(
        'reserve',
        JSON.stringify({ kind: file.kind, bytes: blob.size }),
      )
      const { key } = JSON.parse(await start.text())
      for (let offset = 0; offset < blob.size; offset += partSize) {
        const part = await send('part', blob.slice(offset, offset + partSize), {
          'x-media-id': key,
          'x-media-offset': String(offset),
        })
        const result = JSON.parse(await part.text())
        if (
          result.received !== Math.min(blob.size, offset + partSize) ||
          (result.received === blob.size && result.key !== key)
        )
          throw Error()
        progress(result.received / blob.size)
      }
      return key as string
    },
  }
}
