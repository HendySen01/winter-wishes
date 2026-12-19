import { afterEach, expect, it, vi } from 'vitest'
import { mailbox } from './mailbox'

afterEach(() => vi.unstubAllGlobals())
it('holds a single in-flight request, reuses its receipt on retry and clears sent text', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(Response.json({ sent: true }))
  vi.stubGlobal('fetch', fetch)
  const client = mailbox('link', () => 'grant')
  const draft = client.drafts.reply
  draft.body = '冬天 🎄'
  await Promise.all([client.send('reply'), client.send('reply')])
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(draft.error).toBe('retry')
  await client.send('reply')
  await client.send('reply')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][1]).toMatchObject({
    credentials: 'omit',
    body: fetch.mock.calls[0][1].body,
  })
  expect(draft).toMatchObject({ body: '', attempt: undefined, sent: true })
})
it('uses a fresh request when consent changes and keeps disabled drafts private to the page', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(
      Response.json({ error: 'disabled' }, { status: 403 }),
    )
  vi.stubGlobal('fetch', fetch)
  const client = mailbox('link', () => 'grant')
  const draft = client.drafts.book
  draft.body = 'snow'
  await client.send('book')
  const first = draft.attempt
  draft.consent = true
  await client.send('book')
  expect(first?.consent).toBe(false)
  expect(draft.attempt?.requestId).not.toBe(first?.requestId)
  expect(draft.error).toBe('disabled')
  expect(draft.body).toBe('snow')
  expect(mailbox('link', () => 'grant').drafts.book.body).toBe('')
})
