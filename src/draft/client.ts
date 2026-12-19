import type { Creator } from './cloud'

export class CloudError extends Error {}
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
    if (!response.headers.get('content-type')?.includes('application/json'))
      throw new CloudError('unavailable')
    const data = await response.json()
    if (!response.ok) throw new CloudError(data.error || 'unavailable')
    return data
  } finally {
    clearTimeout(timer)
  }
}
