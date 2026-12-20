import { preview } from 'vite'
import { Readable } from 'node:stream'
import wishes from '../api/wishes'

const origin = new URL(process.env.BETTER_AUTH_URL ?? 'http://127.0.0.1:4185')
if (
  origin.hostname !== '127.0.0.1' ||
  origin.protocol !== 'http:' ||
  !origin.port
)
  throw new Error('Use a loopback preview origin with a port')
const server = await preview({
  preview: {
    host: '127.0.0.1',
    port: Number(origin.port),
    strictPort: true,
    cors: false,
  },
  plugins: [
    {
      name: 'wishes-preview',
      configurePreviewServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next()
          if (
            req.headers.host !== origin.host ||
            req.url.split('?')[0] !== '/api/wishes'
          ) {
            res.writeHead(404).end()
            return
          }
          try {
            const headers = new Headers()
            for (const [key, value] of Object.entries(req.headers))
              if (typeof value === 'string') headers.set(key, value)
            const init: RequestInit & { duplex: 'half' } = {
              method: req.method,
              headers,
              duplex: 'half',
            }
            if (req.method === 'POST')
              init.body = Readable.toWeb(req) as ReadableStream
            const request = new Request(new URL(req.url, origin), init)
            const result = await wishes.fetch(request)
            // An early rejection can leave toWeb paused on backpressure.
            // Discard the untouched body so HTTP/1.1 can parse the next request.
            if (request.body && !request.bodyUsed && !request.body.locked) {
              void request.body
                .pipeTo(new WritableStream())
                .catch(() => req.destroy())
            }
            result.headers.forEach((value, key) => {
              if (key !== 'set-cookie') res.setHeader(key, value)
            })
            res.setHeader('set-cookie', result.headers.getSetCookie())
            res
              .writeHead(result.status)
              .end(Buffer.from(await result.arrayBuffer()))
          } catch {
            res.writeHead(503).end()
          }
        })
      },
    },
  ],
})
server.printUrls()
