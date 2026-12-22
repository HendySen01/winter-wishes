import { reactive, type InjectionKey } from 'vue'
import { CloudError, readJson } from './client'
import { visitorRequest } from './visitor'
import type { Kind, Submission, Mail } from './interactions'
export const mailboxKey: InjectionKey<ReturnType<typeof mailbox>> =
  Symbol('mailbox')

export function mailbox(credential: string, grant: () => string) {
  async function post(body: unknown) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 18000)
    try {
      const response = await visitorRequest(credential, controller.signal, {
        op: 'respond',
        grant: grant(),
        body,
      })
      return await readJson(response)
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
      const result = await post({
        action: 'send',
        ...draft.attempt,
      })
      if (result?.sent !== true) throw new CloudError('unexpected')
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
    async read(before?: string) {
      const mail: Mail = await post({ action: 'read', before })
      if (
        typeof mail?.book !== 'boolean' ||
        typeof mail.reply !== 'boolean' ||
        typeof mail.bottle !== 'boolean' ||
        !Array.isArray(mail.items) ||
        mail.items.some(
          (item) =>
            typeof item?.body !== 'string' ||
            typeof item.signature !== 'string' ||
            typeof item.createdAt !== 'string',
        ) ||
        (mail.before !== undefined && typeof mail.before !== 'string')
      )
        throw new CloudError('unexpected')
      return mail
    },
  }
}
export function mailError(e: unknown) {
  if (e instanceof CloudError) {
    if (e.message === 'platform') return 'platform'
    if (e.message === 'forbidden') return 'originDenied'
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
