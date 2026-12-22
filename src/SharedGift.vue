<script setup lang="ts">
import { Clock3, LockKeyhole, Snowflake } from '@lucide/vue'
import { zone } from './draft/share'
import PrivacyLink from './components/PrivacyLink.vue'
import { mailbox, mailboxKey } from './draft/mailbox'
import { provide, ref, shallowRef, nextTick, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { availableTemplate } from './art/templates'
import { normalizeDraft, type WishDraft } from './draft/model'
import { visitorRequest, readGift } from './draft/visitor'
import { transfer } from './draft/transfer'
import { CloudError, readJson } from './draft/client'
import App from './App.vue'
const props = defineProps<{ credential: string }>()
const { t, locale } = useI18n()
const app = shallowRef<InstanceType<typeof App>>()
const draft = shallowRef<WishDraft>()
const status = ref('loading')
const progress = ref('')
const password = ref('')
const opensAt = ref('')
const countdown = ref('')
let grant = ''
provide(
  mailboxKey,
  mailbox(props.credential, () => grant),
)
let timer: number | undefined
let controller: AbortController | undefined
function resume() {
  if (status.value === 'waiting' && !document.hidden) void load()
}
document.addEventListener('visibilitychange', resume)
window.addEventListener('pageshow', resume)
onUnmounted(() => {
  clearInterval(timer)
  controller?.abort()
  document.removeEventListener('visibilitychange', resume)
  window.removeEventListener('pageshow', resume)
})
function waitForGift(start: string, server: string) {
  opensAt.value = start
  const deadline = performance.now() + Date.parse(start) - Date.parse(server)
  function tick() {
    const seconds = Math.max(
      0,
      Math.ceil((deadline - performance.now()) / 1000),
    )
    countdown.value = [
      Math.floor(seconds / 3600),
      Math.floor(seconds / 60) % 60,
      seconds % 60,
    ]
      .map((n) => String(n).padStart(2, '0'))
      .join(' : ')
    if (!seconds && !document.hidden) void load()
  }
  timer = window.setInterval(tick, 500)
  tick()
}
function failed(error: unknown) {
  draft.value = undefined
  grant = ''
  progress.value = ''
  if (error instanceof CloudError && error.wait) {
    status.value = 'waiting'
    waitForGift(error.wait.opensAt, error.wait.serverTime)
    return
  }
  const code = error instanceof CloudError ? error.message : 'unavailable'
  status.value =
    code === 'missing' ? 'closed' : code === 'forbidden' ? 'originDenied' : code
}
async function confirmOpen() {
  if (status.value) return false
  const check = new AbortController()
  const timeout = setTimeout(() => check.abort(), 18000)
  try {
    const response = await visitorRequest(props.credential, check.signal, {
      op: 'openGift',
      grant,
    })
    if ((await readJson(response))?.opened !== true)
      throw new CloudError('unexpected')
    return true
  } catch (e) {
    failed(e)
    return false
  } finally {
    clearTimeout(timeout)
  }
}
async function load() {
  clearInterval(timer)
  controller?.abort()
  const request = (controller = new AbortController())
  const { signal } = request
  status.value = 'loading'
  progress.value = ''
  const timeout = setTimeout(() => request.abort(), 18000)
  try {
    if (!props.credential) throw new CloudError('lostLink')
    if (!/^[\w-]{43}$/.test(props.credential)) throw new CloudError('closed')
    const body = password.value ? { password: password.value } : {}
    password.value = ''
    const response = await visitorRequest(props.credential, signal, {
      op: 'visit',
      body,
    })
    const { content, assets, grant: issued } = await readGift(response)
    if (controller !== request) return
    grant = issued
    clearTimeout(timeout)
    if (availableTemplate(content.art.id)?.version !== content.art.version)
      throw new CloudError('unsupported')
    draft.value = normalizeDraft(content)
    await nextTick()
    if (controller !== request || signal.aborted) return
    const files = assets.filter((asset) => asset.kind === 'stored')
    const client = transfer(props.credential, signal, grant)
    let missing = false
    for (const [i, file] of files.entries()) {
      if (controller !== request || signal.aborted) return
      progress.value = i + 1 + ' / ' + files.length
      try {
        const blob = await client.read(file.key)
        if (controller !== request || signal.aborted) return
        if (!(await app.value?.restore(file.key, blob))) missing = true
      } catch (e) {
        if (controller !== request || signal.aborted) return
        if (
          e instanceof CloudError &&
          !['mediaMissing', 'mediaInvalid', 'network', 'unavailable'].includes(
            e.message,
          )
        )
          throw e
        missing = true
      }
    }
    if (controller !== request || signal.aborted) return
    progress.value = ''
    status.value = missing ? 'partial' : ''
  } catch (e) {
    if (controller !== request) return
    failed(e)
  } finally {
    clearTimeout(timeout)
  }
}
void load()
</script>
<template>
  <App
    v-if="draft"
    ref="app"
    visitor-only
    :confirm-open="confirmOpen"
    :initial-draft="draft"
    :inert="status ? true : undefined"
  />
  <main v-if="status" class="shared-status">
    <section>
      <Clock3 v-if="status === 'waiting'" :size="32" />
      <LockKeyhole
        v-else-if="['locked', 'wrongPassword', 'limited'].includes(status)"
        :size="32"
      />
      <Snowflake v-else :size="32" />
      <h1>Winter Wishes</h1>
      <p role="status">{{ t('cloud.' + status) }} {{ progress }}</p>
      <PrivacyLink />
      <template v-if="status === 'waiting'">
        <div class="countdown" role="timer">{{ countdown }}</div>
        <time :datetime="opensAt"
          >{{ new Date(opensAt).toLocaleString(locale) }} · {{ zone }}</time
        >
      </template>
      <form
        v-if="['locked', 'wrongPassword', 'limited'].includes(status)"
        @submit.prevent="load"
      >
        <input
          v-model="password"
          type="password"
          required
          maxlength="128"
          autocomplete="off"
          :aria-label="t('cloud.accessPassword')"
          :placeholder="t('cloud.accessPassword')"
        />
        <button>{{ t('cloud.unlock') }}</button>
      </form>
      <a
        v-if="status === 'platform'"
        href="/"
        target="_blank"
        rel="noopener noreferrer"
        >{{ t('cloud.signInPreview') }}</a
      >
      <button
        v-if="
          [
            'unavailable',
            'reauthorize',
            'traffic',
            'unexpected',
            'network',
            'platform',
            'partial',
          ].includes(status)
        "
        @click="load()"
      >
        {{ t('cloud.retry') }}
      </button>
      <button v-if="status === 'partial'" @click="status = ''">
        {{ t('cloud.proceed') }}
      </button>
    </section>
  </main>
</template>
<style scoped>
.shared-status {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  overflow: auto;
  text-align: center;
  padding: max(24px, env(safe-area-inset-top))
    max(20px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom))
    max(20px, env(safe-area-inset-left));
  background:
    radial-gradient(circle at 14% 22%, #edbf9f80 1px, transparent 2px),
    radial-gradient(circle at 76% 16%, #fff6dc80 1px, transparent 2px),
    radial-gradient(circle at 85% 78%, #eec3b86b 1px, transparent 2px),
    radial-gradient(ellipse at 50% 35%, #4b2732, #120c15 74%);
  color: #ffe1c8;
}
section {
  margin: auto;
  max-width: 100%;
  min-width: 0;
}
svg {
  color: #edbfa1;
  stroke-width: 1.3;
}
h1 {
  font:
    italic clamp(34px, 7vw, 58px) 'Cormorant Garamond',
    serif;
  margin: 14px 0 0;
}
p {
  max-width: 28em;
  line-height: 1.7;
  margin: 12px auto 22px;
}
.countdown {
  font-size: clamp(24px, 7vw, 54px);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  color: #ffdcaf;
  overflow-wrap: anywhere;
}
time {
  display: block;
  margin-top: 14px;
  color: #e9bda8;
  font-size: 14px;
}
form {
  width: min(100%, 290px);
  margin: auto;
}
input {
  font-size: 16px;
  width: 100%;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid #e4af8d77;
  background: #160f19aa;
  color: #fff2dc;
  margin-bottom: 16px;
}
a {
  display: block;
  color: inherit;
  margin-bottom: 16px;
}
button + button {
  margin-left: 10px;
}
button {
  background: #ffd5b2;
  color: #321d26;
  cursor: pointer;
  font: inherit;
  border: 0;
  border-radius: 24px;
  padding: 12px 26px;
}
</style>
