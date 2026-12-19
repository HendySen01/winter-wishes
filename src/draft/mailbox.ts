import { reactive, type InjectionKey } from 'vue'
import { CloudError } from './client'
import type { Kind, Submission, Mail } from './interactions'
export const mailboxKey: InjectionKey<ReturnType<typeof mailbox>> =
  Symbol('mailbox')

export function mailbox(credential: string, grant: () => string) {
  async function post<T>(body: unknown) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 18000)
    try {
      const response = await fetch('/api/wishes?op=respond', {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          authorization: 'Bearer ' + credential,
          'x-wishes-grant': grant(),
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const result = await response.json()
      if (!response.ok) throw new CloudError(result.error)
      return result as T
    } finally {
      clearTimeout(timer)
    }
  }
  // Keep an uncertain send tied to the same request even across dialog closes.
  const compose = (kind: Kind) =>
    reactive({
      kind,
      body: '',
      signature: '',
      consent: false,
      confirm: false,
      busy: false,
      sent: false,
      error: '',
      attempt: undefined as Submission | undefined,
    })
  const drafts = {
    reply: compose('reply'),
    bottle: compose('bottle'),
    book: compose('book'),
  }
  async function send(kind: Kind) {
    const draft = drafts[kind]
    if (draft.busy || draft.sent) return
    draft.busy = true
    draft.error = ''
    try {
      const { body, signature, consent, attempt } = draft
      if (
        !attempt ||
        attempt.body !== body ||
        attempt.signature !== signature ||
        attempt.consent !== consent
      )
        draft.attempt = {
          body,
          signature,
          consent,
          kind,
          requestId: crypto.randomUUID(),
        }
      const result = await post<{ sent: true }>({
        action: 'send',
        ...draft.attempt,
      })
      if (!result.sent) throw Error()
      Object.assign(draft, compose(kind), { sent: true })
    } catch (e) {
      draft.error = mailError(e)
    } finally {
      draft.busy = false
    }
  }
  return {
    drafts,
    send,
    read: (before?: string) => post<Mail>({ action: 'read', before }),
  }
}
export function mailError(e: unknown) {
  if (e instanceof CloudError) {
    if (e.message === 'traffic') return 'limited'
    if (
      ['disabled', 'limited', 'duplicate', 'invalid', 'full'].includes(
        e.message,
      )
    )
      return e.message
    if (
      ['missing', 'linkExpired', 'reauthorize', 'waiting', 'unopened'].includes(
        e.message,
      )
    )
      return 'lost'
  }
  return 'retry'
}
