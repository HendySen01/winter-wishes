import type { Creator } from './cloud'

export class CloudError extends Error {
  constructor(
    message: string,
    readonly wait?: { opensAt: string; serverTime: string },
  ) {
    super(message)
  }
}

const creatorErrors = new Set([
  'anonymous',
  'signedOut',
  'expired',
  'forbidden',
  'credentials',
  'invalid',
  'traffic',
  'limited',
  'missing',
  'conflict',
  'unsupported',
  'mediaMissing',
  'mediaInvalid',
  'quota',
  'draftFull',
  'historyFull',
  'incomplete',
  'unlinked',
  'badDates',
  'policyConflict',
  'receiptConflict',
])

export async function readJson(response: Response) {
  if (
    response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  )
    throw new CloudError('unexpected')
  try {
    return await response.json()
  } catch {
    throw new CloudError('unexpected')
  }
}

// Only known application codes may reach translation keys. Never render a
// provider's error object, message, HTML or arbitrary string.
export async function checkResponse(response: Response, codes = creatorErrors) {
  if (response.ok) return
  const data = await readJson(response).catch(() => null)
  const code = data?.error
  if (
    data?.vercel_auth_enabled === true ||
    data?.message === 'Protected by Vercel Authentication' ||
    code?.message === 'Protected deployment' ||
    response.headers.has('x-vercel-mitigated') ||
    response.headers.has('x-vercel-challenge-token')
  )
    throw new CloudError('platform')
  if (code === 'waiting' && codes.has(code) && response.status === 425) {
    const { opensAt, serverTime } = data
    if (
      typeof opensAt === 'string' &&
      typeof serverTime === 'string' &&
      Date.parse(opensAt) > Date.parse(serverTime)
    )
      throw new CloudError('waiting', { opensAt, serverTime })
    throw new CloudError('unexpected')
  }
  if (code !== 'waiting' && codes.has(code)) throw new CloudError(code)
  // Every legitimate application 401 carries an allowlisted code above. Any
  // remaining 401 comes from edge/platform access protection (e.g. Vercel Auth).
  if (response.status === 401) throw new CloudError('platform')
  throw new CloudError(response.status >= 500 ? 'unavailable' : 'unexpected')
}
export async function request<T>(
  operation: string,
  body?: unknown,
  creator?: Creator,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 18000)
  try {
    const response = await fetch('/api/wishes?op=' + operation, {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      headers: {
        'content-type': 'application/json',
        'x-wishes-user': creator?.id ?? '',
        'x-wishes-session': creator?.sessionId ?? '',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    await checkResponse(response)
    return await readJson(response)
  } finally {
    clearTimeout(timer)
  }
}
