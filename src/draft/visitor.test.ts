import { afterEach, expect, it, vi } from 'vitest'
import { readGift, visitorRequest } from './visitor'
import { mailbox, mailError } from './mailbox'
import { transfer } from './transfer'
import { CloudError, request } from './client'
import { defaultDraft } from './model'
import { parseShareLocation } from './share'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const signal = new AbortController().signal
const visit = () => visitorRequest('link', signal, { op: 'visit', body: {} })
const blocked = () =>
  Response.json(
    {
      vercel_auth_enabled: true,
      error: { message: 'Protected deployment' },
      message: 'Protected by Vercel Authentication',
    },
    { status: 401 },
  )

it.each(['1', '0'])(
  'applies one transport policy to every visitor operation (preview=%s)',
  async (preview) => {
    vi.stubEnv('WISHES_PREVIEW', preview)
    const fetch = vi.fn().mockImplementation(async () => blocked())
    vi.stubGlobal('fetch', fetch)
    const client = mailbox('link', () => 'grant')
    for (const call of [
      visit,
      () => visitorRequest('link', signal, { op: 'openGift', grant: 'grant' }),
      () => transfer('link', signal, 'grant').read('photo'),
      () => client.read(),
    ])
      await expect(call()).rejects.toThrow(/^platform$/)
    client.drafts.book.body = 'test'
    await client.send('book')
    expect(client.drafts.book).toMatchObject({
      error: 'platform',
      body: 'test',
      sent: false,
    })
    expect(fetch.mock.calls.map(([url]) => url.split('=')[1])).toEqual([
      'visit',
      'openGift',
      'sharedMedia',
      'respond',
      'respond',
    ])
    for (const [index, [, options]] of fetch.mock.calls.entries()) {
      expect(options).toMatchObject({
        method: 'POST',
        mode: 'same-origin',
        credentials: preview === '1' ? 'same-origin' : 'omit',
        cache: 'no-store',
        redirect: 'error',
      })
      expect(options.headers.authorization).toBe('Bearer link')
      expect(options.headers['x-wishes-grant']).toBe(
        index ? 'grant' : undefined,
      )
      expect(options.headers).not.toHaveProperty('x-wishes-user')
      expect(options.headers).not.toHaveProperty('x-wishes-session')
    }
  },
)
it.each([
  [401, 'locked', 'locked'],
  [401, 'wrongPassword', 'wrongPassword'],
  [401, 'reauthorize', 'reauthorize'],
  [410, 'linkExpired', 'linkExpired'],
  [404, 'missing', 'missing'],
  [429, 'traffic', 'traffic'],
  [425, 'waiting', 'unexpected'],
  [403, { detail: 'private' }, 'unexpected'],
  [400, 'loading', 'unexpected'],
  [404, 'secret.test', 'unexpected'],
  [503, null, 'unavailable'],
] as const)('normalizes %i / %j', async (status, error, expected) => {
  vi.stubEnv('WISHES_PREVIEW', '1')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ error }, { status })),
  )
  await expect(visit()).rejects.toMatchObject({ message: expected })
})
it('only starts a countdown for a usable server interval', async () => {
  const wait = {
    serverTime: '2026-01-01T00:00:00.000Z',
    opensAt: '2026-01-01T00:00:02.000Z',
  }
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: 'waiting', ...wait }, { status: 425 }),
      ),
  )
  await expect(visit()).rejects.toMatchObject({ message: 'waiting', wait })
})
it('rejects network errors, HTML, broken JSON and invalid success payloads safely', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error('private'))
    .mockResolvedValueOnce(
      new Response('<html>private</html>', { status: 403 }),
    )
    .mockResolvedValueOnce(
      new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: { message: 'private' } }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json({ items: [null] }))
    .mockResolvedValueOnce(Response.json({ sent: 'false' }))
  vi.stubGlobal('fetch', fetch)
  await expect(visit()).rejects.toThrow(/^network$/)
  await expect(visit()).rejects.toThrow(/^unexpected$/)
  await expect(readGift(await visit())).rejects.toThrow(/^unexpected$/)
  await expect(request('session')).rejects.toThrow(/^unexpected$/)
  const client = mailbox('link', () => 'grant')
  await expect(client.read()).rejects.toThrow(/^unexpected$/)
  await client.send('reply')
  expect(client.drafts.reply).toMatchObject({ sent: false, error: 'retry' })
})
it('never falls back to legacy reads after a missing or malformed grant', async () => {
  const snapshot = {
    content: defaultDraft(),
    assets: [],
    snapshotId: 'id',
    sourceRevision: 1,
  }
  const grant = '1797700000000.' + 'x'.repeat(43)
  const wrap = (value: string) =>
    Response.json(snapshot, { headers: { 'x-wishes-grant': value } })
  await expect(readGift(wrap(grant))).resolves.toMatchObject({ grant })
  await expect(readGift(wrap('bad'))).rejects.toThrow(/^unexpected$/)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(transfer('link', signal).read('photo')).rejects.toThrow(
    /^reauthorize$/,
  )
  expect(fetch).not.toHaveBeenCalled()
})
it('classifies edge 401 HTML, Vercel Firewall 403 and app origin 403 distinctly', async () => {
  vi.stubEnv('WISHES_PREVIEW', '0')
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response('<html>Login - Vercel</html>', {
        status: 401,
        headers: { 'Content-Type': 'text/html' },
      }),
    )
    .mockResolvedValueOnce(
      new Response('<html>Blocked</html>', {
        status: 403,
        headers: {
          'Content-Type': 'text/html',
          'x-vercel-mitigated': 'deny',
        },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: 'forbidden' }, { status: 403 }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: 'forbidden' }, { status: 403 }),
    )
  vi.stubGlobal('fetch', fetch)
  await expect(visit()).rejects.toThrow(/^platform$/)
  await expect(visit()).rejects.toThrow(/^platform$/)
  await expect(visit()).rejects.toThrow(/^forbidden$/)
  const client = mailbox('link', () => 'grant')
  client.drafts.reply.body = 'hello'
  await client.send('reply')
  expect(client.drafts.reply).toMatchObject({
    sent: false,
    error: 'originDenied',
    body: 'hello',
  })
  expect(mailError(new CloudError('forbidden'))).toBe('originDenied')
})
it('preserves normalized MIME type on assembled media blobs', async () => {
  const bytes = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 65, 86, 69])
  const fetch = vi.fn().mockResolvedValue(
    new Response(bytes, {
      status: 206,
      headers: {
        'Content-Type': 'Audio/WAV ; charset=binary',
        'Content-Range': `bytes 0-${bytes.length - 1}/${bytes.length}`,
      },
    }),
  )
  vi.stubGlobal('fetch', fetch)
  const blob = await transfer('link', signal, 'grant').read('track-1')
  expect(blob.type).toBe('audio/wav')
  expect(blob.size).toBe(bytes.length)
})
it('parses share credentials cleanly across standard, annotated and redirected URLs', () => {
  const key = 'A'.repeat(43)
  expect(parseShareLocation('?shared', '#gift=' + key)).toEqual({
    shared: true,
    credential: key,
  })
  expect(
    parseShareLocation(
      '?shared&from=singlemessage',
      `#gift=${key}&isappinstalled=0`,
    ),
  ).toEqual({
    shared: true,
    credential: key,
  })
  expect(parseShareLocation('', `#foo=1&gift=${key}`)).toEqual({
    shared: true,
    credential: key,
  })
  expect(parseShareLocation('?shared&_vercel_sso_nonce=abc', '')).toEqual({
    shared: true,
    credential: '',
  })
  expect(parseShareLocation('?template=crystal', '')).toEqual({
    shared: false,
    credential: '',
  })
  expect(parseShareLocation('?shared', '#gift=short')).toEqual({
    shared: true,
    credential: 'short',
  })
})
