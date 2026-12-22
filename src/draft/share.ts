export interface Publication {
  id: string
  name: string
  revision: number
  publishedAt: string
  revokedAt: string | null
  version: number
  opensAt: string | null
  expiresAt: string | null
  openedAt: string | null
  protected: boolean
  expired: boolean
}

export interface SharePolicy {
  opensAt: string | null
  expiresAt: string | null
  password?: string | null
}
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
export function localTime(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}

export function parseShareLocation(search: string, hash: string) {
  const params = new URLSearchParams(search)
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash
  let credential = ''
  let hasGift = false
  if (rawHash.startsWith('gift=')) {
    hasGift = true
    const rest = rawHash.slice(5)
    const split = rest.indexOf('&')
    credential = (split >= 0 ? rest.slice(0, split) : rest).trim()
  } else if (rawHash) {
    const hashParams = new URLSearchParams(rawHash)
    if (hashParams.has('gift')) {
      hasGift = true
      credential = (hashParams.get('gift') ?? '').trim()
    }
  }
  return {
    shared: hasGift || params.has('shared'),
    credential,
  }
}
