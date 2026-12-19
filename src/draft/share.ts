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
