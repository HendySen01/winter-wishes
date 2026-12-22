import { checkResponse, CloudError, readJson } from './client'
import type { GiftSnapshot } from './cloud'

const access = [
  'missing',
  'linkExpired',
  'waiting',
  'reauthorize',
  'traffic',
  'forbidden',
]
const errors = {
  visit: new Set([
    ...access,
    'locked',
    'wrongPassword',
    'limited',
    'unsupported',
  ]),
  openGift: new Set(access),
  sharedMedia: new Set([...access, 'mediaMissing', 'mediaInvalid']),
  respond: new Set([
    ...access,
    'unopened',
    'disabled',
    'limited',
    'duplicate',
    'invalid',
    'full',
  ]),
}

export async function visitorRequest(
  credential: string,
  signal: AbortSignal,
  request:
    | { op: 'visit'; body: { password?: string } }
    | { op: 'openGift'; grant: string }
    | { op: 'sharedMedia'; grant?: string; key: string; range: string }
    | { op: 'respond'; grant: string; body: unknown },
) {
  const { op } = request
  const grant = op === 'visit' ? undefined : request.grant
  if (op !== 'visit' && !grant) throw new CloudError('reauthorize')
  const response = await fetch('/api/wishes?op=' + op, {
    method: 'POST',
    mode: 'same-origin',
    credentials:
      import.meta.env.WISHES_PREVIEW === '1' ? 'same-origin' : 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      authorization: 'Bearer ' + credential,
      ...(grant ? { 'x-wishes-grant': grant } : {}),
      ...(op === 'sharedMedia'
        ? { 'x-media-id': request.key, range: request.range }
        : { 'content-type': 'application/json' }),
    },
    body: 'body' in request ? JSON.stringify(request.body) : undefined,
    signal,
  }).catch(() => {
    throw new CloudError('network')
  })
  await checkResponse(response, errors[op])
  return response
}

export async function readGift(response: Response) {
  const grant = response.headers.get('x-wishes-grant')
  const data: GiftSnapshot = await readJson(response)
  const content = data?.content
  if (
    !grant ||
    !/^\d{13}\.[\w-]{43}$/.test(grant) ||
    typeof data?.snapshotId !== 'string' ||
    !Number.isInteger(data.sourceRevision) ||
    content?.version !== 1 ||
    typeof content.art?.id !== 'string' ||
    !Number.isInteger(content.art.version) ||
    typeof content.card?.title !== 'string' ||
    typeof content.card.message !== 'string' ||
    !content.music?.track ||
    !Array.isArray(content.memories?.items) ||
    !Array.isArray(data.assets) ||
    data.assets.some(
      (asset) =>
        typeof asset?.key !== 'string' ||
        !['stored', 'sample', 'builtin'].includes(asset.kind),
    )
  )
    throw new CloudError('unexpected')
  return { grant, content, assets: data.assets }
}
