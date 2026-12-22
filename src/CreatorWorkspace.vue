<script setup lang="ts">
import { nextTick, computed, onUnmounted, ref, shallowRef } from 'vue'
import { Cloud, X, Gift, Copy, Pencil, Trash2 } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import {
  kinds,
  type Mail,
  type InboxEntry,
  type Moderation,
} from './draft/interactions'
import ShareOptions from './components/ShareOptions.vue'
import PrivacyLink from './components/PrivacyLink.vue'
import { zone, type Publication } from './draft/share'
import App from './App.vue'
import { defaultDraft, type WishDraft } from './draft/model'
import {
  hasLocalMedia,
  type GiftSummary,
  type CloudGift,
  type Creator,
} from './draft/cloud'
import { transfer } from './draft/transfer'
import { CloudError, request } from './draft/client'
import { limitGiftName, validGiftName } from './draft/giftName'

const props = defineProps<{ initialDraft: WishDraft }>()
const { t, locale } = useI18n()
const isPreview = import.meta.env.WISHES_PREVIEW === '1'
const dialog = ref<HTMLDialogElement>()
const email = ref(''),
  password = ref(''),
  register = ref(false)
const user = shallowRef<Creator>()
const current = shallowRef<GiftSummary>()
const list = shallowRef<GiftSummary[]>([])
const draft = shallowRef(props.initialDraft)
const app = shallowRef<InstanceType<typeof App>>()
const progress = ref<number>()
const uploading = ref(false)
let expiryTimer: number | undefined
let deadline = Infinity
let pending: AbortController | undefined
function stopTransfer() {
  pending?.abort()
  pending = undefined
  progress.value = undefined
  uploading.value = false
}
async function checkIdentity(expected: Creator, signal: AbortSignal) {
  const next = await call<Creator>('session')
  if (signal.aborted) throw Error('cancelled')
  if (next.id !== expected.id || next.sessionId !== expected.sessionId)
    throw new CloudError('forbidden')
}
async function restoreMedia() {
  const expected = user.value!
  const assets = [
    ...draft.value.memories.items.map((item) => item.asset),
    draft.value.music.track,
  ].filter((asset) => asset.kind === 'stored')
  if (!assets.length) return
  const controller = (pending = new AbortController())
  const { signal } = controller
  const client = transfer(expected, signal)
  let missing = false
  try {
    await nextTick()
    const target = app.value
    for (const [index, { key }] of assets.entries()) {
      if (signal.aborted) return
      progress.value = index / assets.length
      try {
        const blob = await client.read(key)
        await checkIdentity(expected, signal)
        if (!(await target?.restore(key, blob))) missing = true
      } catch (e) {
        if (signal.aborted) return
        if (
          e instanceof CloudError &&
          ['expired', 'forbidden', 'anonymous', 'signedOut'].includes(e.message)
        )
          throw e
        missing = true
      }
    }
    if (!signal.aborted) await checkIdentity(expected, signal)
    if (missing && !signal.aborted) error.value = 'mediaMissing'
  } finally {
    if (pending === controller) stopTransfer()
  }
}
function upload() {
  void run(async () => {
    const files = app.value?.localFiles()
    if (!files?.length) throw new CloudError('unlinked')
    const expected = user.value!
    const controller = (pending = new AbortController())
    const { signal } = controller
    const client = transfer(expected, signal)
    uploading.value = true
    progress.value = 0
    try {
      for (const [index, file] of files.entries()) {
        const key = await client.upload(file, (value) => {
          if (!signal.aborted) progress.value = (index + value) / files.length
        })
        await checkIdentity(expected, signal)
        if (signal.aborted) return
        app.value?.uploaded(file, key)
      }
      uploaded.value = true
    } catch (e) {
      if (!signal.aborted) throw e
    } finally {
      if (pending === controller) stopTransfer()
    }
  })
}
const uploaded = ref(false)
const options = ref<InstanceType<typeof ShareOptions>>()
const editing = shallowRef<Publication>()
const qr = ref('')
function clearFeedback() {
  manual.value = notice.value = qr.value = ''
}
function editPolicy(row?: Publication) {
  clearFeedback()
  error.value = ''
  editing.value = row
  void nextTick(() => dialog.value?.scrollTo(0, 0))
}
function updatePolicy() {
  const row = editing.value!
  void run(async () => {
    const policy = options.value!.settings()
    if (!window.confirm(t('cloud.changeNote'))) return
    await publication({
      action: 'policy',
      id: row.id,
      version: row.version,
      policy,
    })
    editing.value = undefined
    shares.value = await publication<Publication[]>({ action: 'list' })
    notice.value = 'updated'
  })
}
const shares = shallowRef<Publication[]>([])
const managing = ref(false)
const notice = ref('')
const manual = ref('')
const feedback = ref<HTMLElement>()
let attempt: { id: string; revision: number; requestId: string } | undefined
function closeLibrary() {
  password.value = ''
  options.value?.clearPassword()
  leaveShares()
}
const inbox = shallowRef<{ row: Publication; mail: Mail<InboxEntry> }>()
const inboxTitle = ref<HTMLElement>()
function moderate(row: Publication, cmd: Moderation = { action: 'inbox' }) {
  if (cmd.action === 'delete' && !window.confirm(t('mail.remove'))) return
  void run(async () => {
    const expected = user.value!
    const mail = await call<Mail<InboxEntry>>(
      'inbox',
      { id: row.id, ...cmd },
      expected,
    )
    await checkIdentity(expected, listeners.signal)
    const previous =
      cmd.action === 'inbox' && cmd.before ? inbox.value?.mail.items : undefined
    if (previous) mail.items.unshift(...previous)
    inbox.value = { row, mail }
    await nextTick()
    if (previous) {
      const firstNew =
        dialog.value?.querySelectorAll<HTMLElement>('.inbox article')[
          previous.length
        ]
      if (firstNew) {
        firstNew.focus()
        return
      }
    }
    inboxTitle.value?.focus()
    dialog.value?.scrollTo(0, 0)
  })
}
function leaveInbox() {
  const id = inbox.value?.row.id
  inbox.value = undefined
  void nextTick(() =>
    dialog.value
      ?.querySelector<HTMLButtonElement>('[data-inbox="' + id + '"]')
      ?.focus(),
  )
}
function leaveShares() {
  inbox.value = undefined
  editing.value = undefined
  managing.value = false
  clearFeedback()
  shares.value = []
}
async function publication<T>(body: unknown) {
  const expected = user.value!
  const result = await call<T>('publications', body, expected)
  await checkIdentity(expected, listeners.signal)
  return result
}
function manage() {
  void run(async () => {
    clearFeedback()
    shares.value = await publication<Publication[]>({ action: 'list' })
    managing.value = true
  })
}
function publish() {
  const item = current.value
  if (!item || dirty.value || localMedia.value) return
  void run(async () => {
    const policy = options.value!.settings()
    const summary = [
      t(policy.password ? 'cloud.protected' : 'cloud.noPassword'),
      policy.opensAt
        ? t('cloud.opens') +
          ' ' +
          new Date(policy.opensAt).toLocaleString(locale.value)
        : t('cloud.immediate'),
      policy.expiresAt
        ? t('cloud.ends') +
          ' ' +
          new Date(policy.expiresAt).toLocaleString(locale.value)
        : t('cloud.forever'),
    ]
    if (
      !window.confirm(
        summary.join(' · ') + ' (' + zone + ')\n\n' + t('cloud.confirmPublish'),
      )
    )
      return
    if (attempt?.id !== item.id || attempt.revision !== item.revision)
      attempt = {
        id: item.id,
        revision: item.revision,
        requestId: crypto.randomUUID(),
      }
    const receipt = await publication<Publication>({
      action: 'publish',
      ...attempt,
      policy,
    }).catch((e) => {
      if (e instanceof CloudError && e.message === 'receiptConflict')
        attempt = undefined
      if (e instanceof CloudError && e.message === 'conflict') {
        attempt = undefined
        throw new CloudError('publishConflict')
      }
      throw e
    })
    attempt = undefined
    shares.value = [receipt]
    managing.value = true
    notice.value = receipt.revokedAt
      ? 'revoked'
      : receipt.expired
        ? 'linkExpired'
        : 'ready'
    shares.value = await publication<Publication[]>({ action: 'list' })
  })
}
function copyLink(id: string, showCode = false) {
  void run(async () => {
    clearFeedback()
    const { credential } = await publication<{ credential: string }>({
      action: 'link',
      id,
    })
    const link = location.origin + '/?shared#gift=' + credential
    const before = epoch
    if (showCode) {
      const { toDataURL } = await import('qrcode')
      const image = await toDataURL(link, {
        margin: 4,
        scale: 12,
        errorCorrectionLevel: 'M',
      })
      if (before === epoch) qr.value = image
    } else
      try {
        await navigator.clipboard.writeText(link)
        if (before === epoch) notice.value = 'copied'
      } catch {
        if (before === epoch) manual.value = link
      }
    await nextTick()
    if (before === epoch) feedback.value?.scrollIntoView({ block: 'nearest' })
  })
}
function revoke(id: string) {
  if (!window.confirm(t('cloud.confirmRevoke'))) return
  void run(async () => {
    clearFeedback()
    await publication({ action: 'revoke', id })
    shares.value = shares.value.map((row) =>
      row.id === id ? { ...row, revokedAt: new Date().toISOString() } : row,
    )
    notice.value = 'revoked'
  })
}
const sceneKey = ref(0)
const busy = ref(false)
const error = ref('')
const dirty = ref(false)
const status = ref<
  'local' | 'unsaved' | 'saving' | 'saved' | 'failed' | 'conflict'
>('local')
const localMedia = computed(() => hasLocalMedia(draft.value))
const name = ref('')
const nameField = ref<HTMLInputElement>()
const composing = ref(false)
// v-model commits composition text only after compositionend. Also correct the
// DOM when truncating back to an unchanged value (Vue may skip that patch).
const inputName = computed({
  get: () => name.value,
  set: (value: string) => {
    const limited = limitGiftName(value)
    if (limited !== value && nameField.value) nameField.value.value = limited
    name.value = limited
  },
})
const selected = shallowRef<GiftSummary>()
type Action = 'new' | 'import' | 'rename' | 'duplicate' | 'rescue' | 'delete'
const action = ref<Action>()
let creationId = ''
let epoch = 0
let probe = 0
let recovery:
  { userId: string; current: GiftSummary; draft: WishDraft } | undefined
const signal = 'winter-wishes.account'
const listeners = new AbortController()

function changed(value: WishDraft) {
  draft.value = value
  dirty.value = true
  if (status.value !== 'saving' && status.value !== 'conflict')
    status.value = 'unsaved'
}
function reset(value = props.initialDraft, gift?: GiftSummary) {
  uploaded.value = false
  current.value = gift
  draft.value = value
  dirty.value = false
  status.value = gift ? 'saved' : 'local'
  sceneKey.value++
}
function clear(expired = false) {
  clearTimeout(expiryTimer)
  deadline = Infinity
  stopTransfer()
  epoch++
  leaveShares()
  attempt = undefined
  busy.value = false
  if (expired && user.value && current.value && dirty.value)
    recovery = {
      userId: user.value.id,
      current: current.value,
      draft: draft.value,
    }
  if (!expired) recovery = undefined
  if (current.value || !expired) reset()
  list.value = []
  user.value = undefined
  selected.value = undefined
  action.value = undefined
  register.value = false
  name.value = email.value = password.value = ''
  error.value = expired ? 'expired' : ''
}
function notifyAccount(event: 'login' | 'logout') {
  try {
    localStorage.setItem(signal, event + Date.now())
  } catch {
    /* Recheck on focus. */
  }
}
function accept(next: Creator) {
  clearTimeout(expiryTimer)
  deadline = Date.now() + next.remainingMs
  expiryTimer = window.setTimeout(() => clear(true), next.remainingMs)
  user.value = next
  if (recovery?.userId === next.id) {
    if (!discard()) {
      user.value = undefined
      error.value = 'expired'
      return false
    }
    reset(recovery.draft, recovery.current)
    changed(recovery.draft)
  }
  recovery = undefined
  return true
}
async function run(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const token = epoch
  try {
    await fn()
  } catch (e) {
    if (token !== epoch) return
    const reason = e instanceof CloudError ? e.message : 'unavailable'
    if (reason === 'signedOut') {
      if (user.value || recovery) clear()
    } else if (reason === 'expired' || reason === 'anonymous') {
      if (user.value) clear(true)
      else if (reason === 'expired' || recovery) error.value = 'expired'
    } else if (reason === 'forbidden') {
      clear()
      error.value = 'forbidden'
    } else {
      error.value = reason
      dialog.value?.scrollTo(0, 0)
      if (status.value === 'saving')
        status.value =
          reason === 'conflict' || reason === 'missing' ? 'conflict' : 'failed'
    }
  } finally {
    if (token === epoch) busy.value = false
  }
}
// Ignore late responses after a sign-out or account transition.
async function call<T>(op: string, body?: unknown, expected = user.value) {
  const token = epoch
  const result = await request<T>(op, body, expected)
  if (token !== epoch) throw new Error('stale')
  return result
}
async function gifts<T>(body: unknown, expected = user.value) {
  const result = await call<T>('gifts', body, expected)
  // A storage event may be missing, or arrive after this response.
  const latest = await call<Creator>('session')
  if (latest.sessionId !== expected?.sessionId || latest.id !== expected.id)
    throw new CloudError('forbidden')
  return result
}
async function refresh() {
  list.value = await gifts<GiftSummary[]>({ action: 'list' })
}
async function session() {
  const next = await call<Creator>('session')
  if (user.value && user.value.sessionId !== next.sessionId)
    throw new CloudError('forbidden')
  if (recovery && recovery.userId !== next.id) recovery = undefined
  const rows = await gifts<GiftSummary[]>({ action: 'list' }, next)
  const restoring = recovery?.userId === next.id
  if (accept(next)) {
    list.value = rows
    if (restoring) await restoreMedia()
  }
}
function show() {
  leaveShares()
  action.value = undefined
  dialog.value?.showModal()
  void run(session)
}
function switchForm() {
  register.value = !register.value
  error.value = ''
}
function cancelAction() {
  action.value = undefined
  error.value = ''
}
function authenticate() {
  void run(async () => {
    const body = { email: email.value.trim(), password: password.value }
    password.value = ''
    await call(register.value ? 'register' : 'login', body)
    notifyAccount('login')
    await session()
  })
}
function discard() {
  return (
    (!dirty.value && !localMedia.value) || window.confirm(t('cloud.discard'))
  )
}
function logout() {
  if (!discard()) return
  void run(async () => {
    await call('logout', {})
    clear()
    notifyAccount('logout')
  })
}
function open(item: GiftSummary) {
  if (!discard()) return
  void run(async () => {
    const gift = await gifts<CloudGift>({ action: 'open', id: item.id })
    reset(gift.draft, gift)
    await restoreMedia()
    if (!error.value && current.value?.id === gift.id) dialog.value?.close()
  })
}
function choose(kind: Action, item?: GiftSummary) {
  composing.value = false
  error.value = ''
  action.value = kind
  selected.value = item
  name.value = kind === 'rename' ? item!.name : ''
  creationId = crypto.randomUUID()
}
function remember({ id, name, revision, updatedAt }: GiftSummary) {
  const item = { id, name, revision, updatedAt }
  list.value = [item, ...list.value.filter((row) => row.id !== item.id)]
}
function save() {
  const item = current.value
  if (!item || !dirty.value || busy.value || status.value === 'conflict') return
  const snapshot = draft.value
  void run(async () => {
    status.value = 'saving'
    const updated = await gifts<CloudGift>({
      action: 'save',
      id: item.id,
      revision: item.revision,
      draft: snapshot,
    })
    current.value = updated
    uploaded.value = false
    remember(updated)
    dirty.value = draft.value !== snapshot
    status.value = dirty.value ? 'unsaved' : 'saved'
  })
}
function submit() {
  const kind = action.value
  const row = selected.value
  if (!kind || (kind === 'new' && !discard())) return
  if (kind !== 'delete') {
    if (composing.value || !validGiftName(name.value)) return
    name.value = name.value.trim()
  }
  void run(async () => {
    if (kind === 'delete' && row) {
      if (row.id === current.value?.id && !discard()) return
      await gifts({ action: 'delete', id: row.id, revision: row.revision })
      list.value = list.value.filter((item) => item.id !== row.id)
      if (current.value?.id === row.id) reset()
    } else if (kind === 'rename' && row) {
      const updated = await gifts<CloudGift>({
        action: 'rename',
        name: name.value,
        id: row.id,
        revision: row.revision,
      })
      remember(updated)
      if (
        current.value?.id === row.id &&
        current.value.revision === row.revision
      )
        current.value = updated
    } else {
      const value =
        kind === 'new'
          ? defaultDraft()
          : kind === 'duplicate' && row
            ? (await gifts<CloudGift>({ action: 'open', id: row.id })).draft
            : draft.value
      const created = await gifts<CloudGift>({
        action: 'create',
        id: creationId,
        name: name.value,
        draft: value,
      })
      remember(created)
      if (kind === 'new') reset(created.draft, created)
      else if (kind !== 'duplicate') {
        current.value = created
        uploaded.value = false
        dirty.value = draft.value !== value
        status.value = dirty.value ? 'unsaved' : 'saved'
      }
    }
    action.value = undefined
    name.value = ''
    selected.value = undefined
  })
}
async function reconcile() {
  const previous = user.value
  const pending = recovery
  if (!previous && !pending) return
  const check = ++probe
  const obsolete = () =>
    check !== probe || previous !== user.value || pending !== recovery
  try {
    const next = await request<Creator>('session')
    if (obsolete()) return
    if (
      previous
        ? next.sessionId !== previous.sessionId
        : pending?.userId !== next.id
    )
      clear()
  } catch (e) {
    if (obsolete()) return
    // Transport failures say nothing about the identity. Keep the edits.
    if (!(e instanceof CloudError)) return
    if (e.message === 'signedOut') clear()
    else if (previous && (e.message === 'expired' || e.message === 'anonymous'))
      clear(true)
  }
}
function recheck() {
  if (user.value && Date.now() >= deadline) {
    clear(true)
    return
  }
  if (!document.hidden && (!busy.value || pending)) void reconcile()
}
window.addEventListener(
  'storage',
  (event) => {
    if (event.key === signal) void reconcile()
  },
  { signal: listeners.signal },
)
window.addEventListener('pageshow', recheck, { signal: listeners.signal })
window.addEventListener('focus', recheck, { signal: listeners.signal })
document.addEventListener('visibilitychange', recheck, {
  signal: listeners.signal,
})
window.addEventListener(
  'beforeunload',
  (event) => {
    if (!dirty.value && !recovery && !localMedia.value) return
    event.preventDefault()
    event.returnValue = true
  },
  { signal: listeners.signal },
)
const fallbackCheck = window.setInterval(recheck, 15000)
onUnmounted(() => {
  stopTransfer()
  clearTimeout(expiryTimer)
  clearInterval(fallbackCheck)
  listeners.abort()
})
</script>

<template>
  <App ref="app" :key="sceneKey" :initial-draft="draft" @change="changed">
    <template #cloud="{ busy: importing }">
      <button
        type="button"
        class="cloud-entry"
        :disabled="importing || busy"
        @click="show"
        aria-haspopup="dialog"
      >
        <Cloud :size="16" aria-hidden="true" /><span
          >{{ t('cloud.heading')
          }}<small
            v-if="current || dirty || error === 'expired'"
            role="status"
            >{{
              t('cloud.' + (error === 'expired' ? 'expiredShort' : status))
            }}</small
          ></span
        >
      </button>
    </template>
  </App>
  <dialog
    ref="dialog"
    class="library"
    aria-labelledby="library-title"
    @cancel="busy && $event.preventDefault()"
    @close="closeLibrary"
  >
    <header>
      <h2 id="library-title">
        {{ t(managing ? 'cloud.manage' : 'cloud.heading') }}
      </h2>
      <button
        :aria-label="t('cloud.close')"
        :disabled="busy"
        @click="dialog?.close()"
      >
        <X :size="18" />
      </button>
    </header>
    <PrivacyLink />
    <p v-if="error" role="alert">{{ t('cloud.' + error) }}</p>
    <button
      v-if="error === 'publishConflict' && current"
      :disabled="busy"
      @click="open(current)"
    >
      {{ t('cloud.reopen') }}
    </button>
    <div v-if="progress !== undefined" role="status">
      <progress :value="progress" max="1" /> {{ Math.floor(progress * 100) }}%
      <button v-if="uploading" @click="stopTransfer">
        {{ t('cloud.cancel') }}
      </button>
    </div>
    <p v-else-if="busy" role="status">
      {{ t(status === 'saving' ? 'cloud.saving' : 'cloud.loading') }}
    </p>
    <form v-if="!user" @submit.prevent="authenticate">
      <p>{{ t('cloud.intro') }}</p>
      <label
        >{{ t('cloud.email')
        }}<input
          v-model="email"
          type="email"
          autocomplete="username"
          maxlength="254"
          required
      /></label>
      <label
        >{{ t('cloud.password')
        }}<input
          v-model="password"
          type="password"
          :autocomplete="register ? 'new-password' : 'current-password'"
          minlength="12"
          maxlength="128"
          required
      /></label>
      <div class="actions">
        <button class="primary" :disabled="busy">
          {{ t(register ? 'cloud.register' : 'cloud.login') }}
        </button>
        <button type="button" :disabled="busy" @click="switchForm">
          {{ t(register ? 'cloud.login' : 'cloud.register') }}
        </button>
      </div>
      <button
        v-if="error === 'unavailable'"
        type="button"
        :disabled="busy"
        @click="run(session)"
      >
        {{ t('cloud.refresh') }}
      </button>
    </form>
    <template v-else>
      <div v-if="!managing" class="account">
        <span>{{ user.email }}</span><button :disabled="busy" @click="logout">
          {{ t('cloud.logout') }}
        </button>
      </div>
      <p v-if="localMedia && !managing">{{ t('cloud.media') }}</p>
      <button
        v-if="
          !managing &&
          localMedia &&
          current &&
          !action &&
          app?.localFiles().length
        "
        :disabled="busy"
        @click="upload"
      >
        {{ t('cloud.upload') }}
      </button>
      <form v-if="editing" @submit.prevent="updatePolicy">
        <h3>{{ editing.name }} · {{ t('cloud.options') }}</h3>
        <ShareOptions ref="options" :busy="busy" :row="editing" />
        <div class="actions">
          <button :disabled="busy" type="button" @click="editPolicy()">
            {{ t('cloud.cancel') }}
          </button>
          <button class="primary" :disabled="busy">
            {{ t('cloud.save') }}
          </button>
        </div>
      </form>
      <section v-else-if="inbox" class="inbox">
        <h3 tabindex="-1" ref="inboxTitle">
          {{ inbox.row.name }} · {{ t('mail.inbox') }}
        </h3>
        <div class="actions">
          <button :disabled="busy" @click="leaveInbox">
            ← {{ t('cloud.manage') }}
          </button>
          <button :disabled="busy" @click="moderate(inbox.row)">
            {{ t('cloud.refresh') }}
          </button>
        </div>
        <p>{{ t('mail.retain') }}</p>
        <div class="actions" v-if="!inbox.row.expired && !inbox.row.revokedAt">
          <button
            v-for="kind in kinds"
            :key="kind"
            role="switch"
            :aria-checked="inbox.mail[kind]"
            :aria-label="t('mail.' + kind)"
            :disabled="busy"
            @click="
              moderate(inbox.row, {
                action: 'toggle',
                kind,
                enabled: !inbox.mail[kind],
              })
            "
          >
            {{ t('mail.' + kind) }} ·
            {{ t(inbox.mail[kind] ? 'mail.on' : 'mail.off') }}
          </button>
        </div>
        <p v-if="!inbox.mail.items.length">{{ t('mail.none') }}</p>
        <article v-for="item in inbox.mail.items" tabindex="-1" :key="item.seq">
          <strong
            >{{ t('mail.' + item.kind) }} ·
            {{ t('mail.' + item.state) }}</strong
          >
          <small
            ><bdi>{{ item.signature || t('mail.anonymous') }}</bdi> ·
            {{ new Date(item.createdAt).toLocaleString(locale) }}</small
          >
          <p dir="auto">{{ item.body }}</p>
          <div class="actions">
            <button
              v-if="item.state === 'pending' || item.state === 'hidden'"
              :disabled="busy"
              @click="moderate(inbox.row, { action: 'approve', seq: item.seq })"
            >
              {{ t('mail.approve') }}
            </button>
            <button
              v-if="item.state === 'visible' || item.state === 'pending'"
              :disabled="busy"
              @click="moderate(inbox.row, { action: 'hide', seq: item.seq })"
            >
              {{ t('mail.hide') }}
            </button>
            <button
              :disabled="busy"
              @click="moderate(inbox.row, { action: 'delete', seq: item.seq })"
            >
              {{ t('cloud.delete') }}
            </button>
          </div>
        </article>
        <button
          v-if="inbox.mail.before"
          :disabled="busy"
          @click="
            moderate(inbox.row, { action: 'inbox', before: inbox.mail.before })
          "
        >
          {{ t('mail.more') }}
        </button>
      </section>
      <div v-else-if="managing" class="shares">
        <div class="actions">
          <button :disabled="busy" @click="leaveShares">
            ← {{ t('cloud.heading') }}</button
          ><button :disabled="busy" @click="manage">
            {{ t('cloud.refresh') }}
          </button>
        </div>
        <h3>
          {{ t('cloud.published') }} ·
          {{ shares.filter((s) => !s.revokedAt && !s.expired).length }}
        </h3>
        <p v-if="isPreview" role="note">{{ t('cloud.previewShareNotice') }}</p>
        <p ref="feedback" role="status" v-if="notice">
          {{ t('cloud.' + notice) }}
        </p>
        <figure v-if="qr" ref="feedback">
          <img :src="qr" :alt="t('cloud.qr')" />
          <figcaption>{{ t('cloud.qrHint') }}</figcaption>
          <a :href="qr" download="winter-wishes.png">{{
            t('cloud.download')
          }}</a>
          <button @click="qr = ''">{{ t('cloud.close') }}</button>
        </figure>
        <label v-if="manual" ref="feedback"
          >{{ t('cloud.manual')
          }}<input
            readonly
            :value="manual"
            @focus="($event.target as HTMLInputElement).select()"
        /></label>
        <article
          v-for="row in shares"
          :key="row.id"
          :class="{ revoked: row.revokedAt || row.expired }"
        >
          <div>
            {{ row.name
            }}<small
              >v{{ row.revision }} ·
              {{ new Date(row.publishedAt).toLocaleString(locale) }}</small
            >
            <small
              >{{ t(row.protected ? 'cloud.protected' : 'cloud.noPassword') }} ·
              {{ zone }}</small
            >
            <small v-if="row.opensAt"
              >{{ t('cloud.opens') }}
              {{ new Date(row.opensAt).toLocaleString(locale) }}</small
            >
            <small>{{
              row.expiresAt
                ? t('cloud.ends') +
                  ' ' +
                  new Date(row.expiresAt).toLocaleString(locale)
                : t('cloud.forever')
            }}</small>
            <small class="opened">{{
              row.openedAt
                ? t('cloud.firstOpen') +
                  ' ' +
                  new Date(row.openedAt).toLocaleString(locale)
                : t('cloud.unopened')
            }}</small>
          </div>
          <button :data-inbox="row.id" :disabled="busy" @click="moderate(row)">
            {{ t('mail.inbox') }}
          </button>
          <small v-if="row.revokedAt">{{ t('cloud.revoked') }}</small>
          <small v-else-if="row.expired">{{ t('cloud.linkExpired') }}</small>
          <div class="actions" v-else>
            <button class="primary" :disabled="busy" @click="copyLink(row.id)">
              {{ t('cloud.copy') }}
            </button>
            <button :disabled="busy" @click="copyLink(row.id, true)">
              {{ t('cloud.qr') }}
            </button>
            <button :disabled="busy" @click="editPolicy(row)">
              {{ t('cloud.options') }}
            </button>
            <button :disabled="busy" @click="revoke(row.id)">
              {{ t('cloud.revoke') }}
            </button>
          </div>
        </article>
      </div>
      <form v-else-if="action" @submit.prevent="submit">
        <h3>{{ t('cloud.' + action) }} {{ selected?.name }}</h3>
        <p v-if="action === 'delete'">{{ t('cloud.confirm') }}</p>
        <label v-else
          >{{ t('cloud.name')
          }}<input
            ref="nameField"
            v-model="inputName"
            @compositionstart="composing = true"
            @compositionend="composing = false"
            required
        /></label>
        <div class="actions">
          <button type="button" :disabled="busy" @click="cancelAction">
            {{ t('cloud.cancel') }}
          </button>
          <button
            :class="action === 'delete' ? 'danger' : 'primary'"
            :disabled="
              busy ||
              (action !== 'delete' && (composing || !validGiftName(name)))
            "
          >
            {{ t(action === 'delete' ? 'cloud.delete' : 'cloud.ok') }}
          </button>
        </div>
      </form>
      <template v-else>
        <section>
          <h3><Gift :size="17" /> {{ current?.name || t('cloud.local') }}</h3>
          <p role="status">{{ t('cloud.' + status) }}</p>
          <p v-if="uploaded && dirty">{{ t('cloud.uploaded') }}</p>
          <p v-if="current && localMedia">{{ t('cloud.prepare') }}</p>
          <p
            v-if="
              current &&
              !dirty &&
              !localMedia &&
              (!draft.card.title.trim() || !draft.card.message.trim())
            "
          >
            {{ t('cloud.incomplete') }}
          </p>
          <details
            v-if="current && !dirty"
            :key="current.id"
            class="share-options"
          >
            <summary>
              {{ t('cloud.options') }} · {{ t('cloud.optional') }}
            </summary>
            <ShareOptions ref="options" :busy="busy" />
          </details>
          <p v-if="status === 'conflict'">{{ t('cloud.resolution') }}</p>
          <div class="actions">
            <button
              v-if="!current"
              class="primary"
              :disabled="busy"
              @click="choose('import')"
            >
              {{ t('cloud.import') }}
            </button>
            <button
              v-else-if="dirty && status !== 'conflict'"
              class="primary"
              :disabled="busy || !dirty"
              @click="save"
            >
              {{ t('cloud.save') }}
            </button>
            <button
              v-if="current && !dirty"
              class="primary"
              :disabled="
                busy ||
                localMedia ||
                !draft.card.title.trim() ||
                !draft.card.message.trim()
              "
              @click="publish"
            >
              {{ t('cloud.publish') }}
            </button>
            <button
              v-if="current && dirty"
              :disabled="busy"
              @click="choose('rescue')"
            >
              {{ t('cloud.rescue') }}
            </button>
            <button
              v-if="current"
              :disabled="busy"
              @click="discard() && reset()"
            >
              {{ t('cloud.local') }}
            </button>
          </div>
        </section>
        <div class="actions">
          <button :disabled="busy" @click="manage">
            {{ t('cloud.manage') }}
          </button>
          <button :disabled="busy" @click="choose('new')">
            {{ t('cloud.new') }}
          </button>
          <button :disabled="busy" @click="run(refresh)">
            {{ t('cloud.refresh') }}
          </button>
        </div>
        <p v-if="!list.length && !busy && !error">{{ t('cloud.empty') }}</p>
        <article
          v-for="item in list"
          :key="item.id"
          :class="{ active: item.id === current?.id }"
        >
          <button class="open" :disabled="busy" @click="open(item)">
            {{ item.name }}
            <small
              >{{ new Date(item.updatedAt).toLocaleString(locale) }} · v{{
                item.revision
              }}</small
            >
          </button>
          <div class="actions">
            <button
              v-for="(icon, key) in {
                rename: Pencil,
                duplicate: Copy,
                delete: Trash2,
              }"
              :key="key"
              :disabled="busy"
              :title="t('cloud.' + key)"
              :aria-label="t('cloud.' + key) + ' ' + item.name"
              @click="choose(key, item)"
            >
              <component :is="icon" :size="16" />
            </button>
          </div>
        </article>
      </template>
    </template>
  </dialog>
</template>

<style scoped>
.inbox article {
  display: block;
  border-top: 1px solid #eec59440;
  margin: 18px 0;
  padding-top: 18px;
}
.inbox article p {
  white-space: pre-wrap;
  color: #ffead6;
}
.inbox h3 {
  margin: 15px 0;
}
.library .inbox button[aria-checked='true'] {
  background: #ffdbbf24;
  border-color: #ffdbbf99;
}
.share-options {
  margin: 0 0 12px;
}
.share-options summary {
  color: #fbd4ac;
  cursor: pointer;
  padding: 10px 0;
}
.shares small {
  font-size: 12px;
  line-height: 1.45;
}
.shares .opened {
  color: #ffe5d2;
}
figure {
  margin: 14px 0;
  text-align: center;
}
figure img {
  width: min(100%, 260px);
  border-radius: 10px;
}
figcaption {
  margin: 8px auto;
  line-height: 1.6;
  color: #f3ceac;
}
figure a {
  display: inline-block;
  color: #ffdfbd;
  padding: 12px;
}
.shares article:not(.revoked) {
  background: #ffdbbf0b;
  border: 1px solid #eec5942b;
  padding: 12px;
  border-radius: 13px;
}
.shares article:not(.revoked) > div:first-child {
  color: #ffd2a9;
  font-weight: 600;
}
.shares small {
  font-weight: 400;
}
.shares .revoked {
  color: #d2bdb5;
}
.shares > .actions {
  margin-top: 10px;
}
.shares h3 {
  margin-top: 20px;
}
.shares article {
  flex-wrap: wrap;
}
.cloud-entry,
.library button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 40px;
  min-width: 40px;
  padding: 7px 12px;
  background: #291b23eb;
  color: #ffe2cb;
  border: 1px solid #fac8a342;
  border-radius: 10px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  pointer-events: auto;
}
.cloud-entry {
  margin-left: auto;
  margin-right: 10px;
  line-height: 1.1;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
button:enabled:hover {
  border-color: #ecbf9c;
}
small {
  display: block;
  font-size: 11px;
  color: #e8b691;
  margin-top: 3px;
}
.library {
  width: min(470px, calc(100vw - 24px));
  max-height: calc(100vh - 42px);
  max-height: calc(100svh - 42px);
  padding: clamp(17px, 5vw, 29px);
  background:
    radial-gradient(ellipse at top left, #42252d, transparent 60%), #191118;
  border: 1px solid #825b50;
  color: #ffead6;
  border-radius: 21px;
  box-shadow: 0 18px 70px #08030699;
  font-size: 14px;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
.library::backdrop {
  background: #080509b8;
  backdrop-filter: blur(6px);
}
header,
.account,
article,
.actions,
h3 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
h2 {
  margin: 0;
  font:
    500 32px 'Cormorant Garamond',
    'Songti SC',
    SimSun,
    serif;
}
h3 {
  justify-content: flex-start;
  margin: 0;
  font-size: 16px;
}
p,
.account {
  color: #e2c5b9;
  line-height: 1.6;
  margin: 13px 0;
}
.account button {
  flex-shrink: 0;
}
.account span {
  min-width: 0;
  font-size: 13px;
}
.actions {
  justify-content: flex-start;
  flex-wrap: wrap;
}
label {
  display: block;
  margin: 17px 0;
}
input {
  display: block;
  width: 100%;
  background: #130d13aa;
  margin-top: 7px;
  border: 1px solid #785548;
  border-radius: 9px;
  color: #fff2e4;
  padding: 11px;
  font: inherit;
  font-size: 16px;
}
.library .primary {
  background: #f1c5a0;
  color: #2b171d;
  font-weight: 600;
}
.library .danger {
  background: #883840;
}
[role='alert'] {
  color: #ffb5ac;
}
section {
  background: #ffdbbf0b;
  border-radius: 13px;
  padding: 15px;
  margin-bottom: 18px;
  border: 1px solid #eec5942b;
}
article {
  border-top: 1px solid #fcdabc26;
  margin-top: 13px;
  padding-top: 12px;
}
.library .open {
  display: block;
  text-align: left;
  padding: 3px;
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-size: 16px;
  overflow-wrap: anywhere;
}
.active .open,
.open:hover {
  color: #ffc291;
}
article .actions {
  gap: 4px;
}
@media (max-width: 520px) {
  :global(.experience:not(.is-visitor) .masthead .brand > span:last-child) {
    display: none;
  }
  article {
    flex-wrap: wrap;
  }
  .library .open {
    min-width: 105px;
  }
  .cloud-entry {
    font-size: 12px;
    padding: 5px 8px;
  }
}
@media (max-width: 360px) {
  .account {
    flex-wrap: wrap;
  }
  .account span {
    width: 100%;
  }
  .cloud-entry {
    margin-right: 0;
  }
}
</style>
