export const limits = { reply: 4000, bottle: 160, book: 500 }
export type Kind = keyof typeof limits
export const kinds = Object.keys(limits) as Kind[]
export type Switches = Record<Kind, boolean>
export type Entry = { signature: string; body: string; createdAt: string }
export type InboxEntry = Entry & {
  seq: string
  kind: Kind
  state: 'private' | 'pending' | 'visible' | 'hidden'
}
export type Mail<T = Entry> = Switches & { items: T[]; before?: string }
export type Submission = {
  kind: Kind
  signature: string
  body: string
  consent: boolean
  requestId: string
}
export type Moderation =
  | { action: 'inbox'; before?: string }
  | { action: 'toggle'; kind: Kind; enabled: boolean }
  | { action: 'approve' | 'hide' | 'delete'; seq: string }
