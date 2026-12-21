<script setup lang="ts">
import { computed, ref, onMounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Feather, ArrowLeft, Check, Sparkles } from '@lucide/vue'
import type { mailbox as createMailbox } from '../draft/mailbox'
import { mailError } from '../draft/mailbox'
import PrivacyLink from './PrivacyLink.vue'
import { limits, kinds, type Kind, type Mail } from '../draft/interactions'

const props = defineProps<{
  mailbox: ReturnType<typeof createMailbox>
  theme: string
  reduced: boolean
}>()
const active = defineModel<Kind>()
const { t, locale } = useI18n()
const mail = ref<Mail>()
const error = ref('')
const waiting = ref(false)
const panel = ref<HTMLElement>()
const pages = ref<HTMLElement>()
const reviewButton = ref<HTMLButtonElement>()
function showReview() {
  reviewButton.value?.scrollIntoView({ block: 'center' })
  reviewButton.value?.focus({ preventScroll: true })
}
function showPages() {
  pages.value?.focus()
  pages.value?.scrollIntoView({ block: 'start' })
}
const draft = computed(() => active.value && props.mailbox.drafts[active.value])
const available = computed(() => kinds.filter((k) => mail.value?.[k]))
async function load(before?: string) {
  if (waiting.value) return
  waiting.value = true
  error.value = ''
  try {
    const page = await props.mailbox.read(before)
    if (before && page.book && mail.value)
      page.items.unshift(...mail.value.items)
    mail.value = page
  } catch (e) {
    error.value = mailError(e)
    mail.value = undefined
  } finally {
    waiting.value = false
  }
}
onMounted(() => load())
async function focusTitle() {
  await nextTick()
  const title = panel.value?.querySelector<HTMLElement>('h2')
  title?.focus({ preventScroll: true })
  if (panel.value?.parentElement) panel.value.parentElement.scrollTop = 0
}
function choose(kind: Kind) {
  active.value = kind
  void focusTitle()
  if (kind === 'book') {
    mail.value = undefined
    void load()
  }
}
async function back() {
  const from = active.value
  active.value = undefined
  void load()
  await nextTick()
  const root = panel.value
  const button = root?.querySelector<HTMLButtonElement>(
    'button[data-kind="' + from + '"]',
  )
  ;(button ?? root?.parentElement)?.focus()
}
function review(confirm: boolean) {
  if (!draft.value) return
  draft.value.confirm = confirm
  draft.value.error = ''
  void focusTitle()
}
async function send() {
  const kind = active.value
  if (!kind) return
  await props.mailbox.send(kind)
  if (active.value !== kind) return
  if (draft.value?.error) {
    await nextTick()
    panel.value?.querySelector<HTMLElement>('[role=alert]')?.focus()
  } else await focusTitle()
}
</script>
<template>
  <div ref="panel" class="response" :class="[theme, { still: reduced }]">
    <nav v-if="!active && available.length" :aria-label="t('mail.optional')">
      <button v-for="k in available" :key="k" :data-kind="k" @click="choose(k)">
        <Feather v-if="k === 'reply'" :size="17" /><Sparkles
          v-else-if="k === 'bottle'"
          :size="17"
        /><BookOpen v-else :size="17" />{{ t('mail.' + k) }}
      </button>
    </nav>
    <template v-if="active && draft">
      <button class="back" @click="back">
        <ArrowLeft :size="16" />{{ t('mail.back') }}
      </button>
      <button
        v-if="
          active === 'bottle' && mail?.bottle && !draft.sent && !draft.confirm
        "
        class="back jump scroll-review"
        @click="showReview"
      >
        {{ t('mail.scrollReview') }} ↓
      </button>
      <button
        v-if="active === 'book' && mail?.items.length && !draft.confirm"
        class="back jump"
        @click="showPages"
      >
        {{ t('mail.pages') }} ↓
      </button>
      <div class="heading">
        <svg
          v-if="active === 'bottle'"
          class="bottle"
          width="84"
          height="78"
          viewBox="0 0 84 78"
          aria-hidden="true"
        >
          <g
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
            transform="rotate(12 42 39)"
          >
            <path
              d="M34 16h16v9q0 4 7 8c12 7 8 33-6 35H33c-14-2-18-28-6-35q7-4 7-8Z"
              fill="#bcdde080"
            />
            <path
              d="M30 38q-6 6-2 15M35 22h14"
              stroke="white"
              stroke-width="3"
              stroke-linecap="round"
            />
            <path d="m32 44 19-6 4 14-19 6Z" fill="#fff3d9" />
            <path d="m32 44 12 4 7-10" />
            <path class="cork" d="M34 8h16l-2 9H36Z" fill="#cc9264" />
            <path
              d="m9 22 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm59-14 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"
              fill="#ffe0a6"
            />
          </g>
        </svg>
        <h2 id="response-title" tabindex="-1">{{ t('mail.' + active) }}</h2>
      </div>
      <p v-if="draft.sent" role="status" class="sent">
        <Check :size="20" />{{
          t(active === 'bottle' ? 'mail.sealed' : 'mail.sent')
        }}
      </p>
      <template v-else-if="mail?.[active]">
        <p class="scope">
          {{ t(draft.consent ? 'mail.shared' : 'mail.only') }}
          <PrivacyLink />
        </p>
        <form v-if="!draft.confirm" @submit.prevent="review(true)">
          <textarea
            v-model="draft.body"
            :aria-label="t('mail.' + active)"
            :placeholder="t('mail.prompt' + active)"
            :maxlength="limits[active]"
            :rows="active === 'reply' ? 7 : 3"
            dir="auto"
            required
          />
          <small>{{ draft.body.length }} / {{ limits[active] }}</small>
          <input
            v-model="draft.signature"
            :aria-label="t('mail.sign')"
            :placeholder="t('mail.sign')"
            maxlength="40"
            dir="auto"
            autocomplete="off"
          />
          <label v-if="active === 'book'"
            ><input type="checkbox" v-model="draft.consent" />{{
              t('mail.consent')
            }}</label
          >
          <button
            ref="reviewButton"
            class="send"
            :disabled="!draft.body.trim()"
          >
            {{ t('mail.review') }}
          </button>
        </form>
        <template v-else>
          <p class="writing" dir="auto">{{ draft.body }}</p>
          <p dir="auto">
            — {{ draft.signature.trim() || t('mail.anonymous') }}
          </p>
          <p v-if="draft.error" role="alert" tabindex="-1">
            {{ t('mail.' + draft.error) }}
            <a
              v-if="draft.error === 'platform'"
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              >{{ t('cloud.signInPreview') }}</a
            >
          </p>
          <div class="buttons">
            <button :disabled="draft.busy" @click="review(false)">
              {{ t('mail.edit') }}
            </button>
            <button class="send" :disabled="draft.busy" @click="send">
              {{ t(draft.busy ? 'cloud.loading' : 'mail.send') }}
            </button>
          </div>
        </template>
      </template>
      <p v-else-if="mail && !waiting">{{ t('mail.disabled') }}</p>
      <section
        v-if="active === 'book' && mail?.book && !draft.confirm"
        class="entries"
      >
        <h3 ref="pages" tabindex="-1">{{ t('mail.pages') }}</h3>
        <p v-if="!mail.items.length">{{ t('mail.empty') }}</p>
        <article v-for="(item, i) in mail.items" :key="i">
          <p class="writing" dir="auto">{{ item.body }}</p>
          <bdi>{{ item.signature || t('mail.anonymous') }}</bdi> ·
          {{ new Date(item.createdAt).toLocaleDateString(locale) }}
        </article>
        <button
          v-if="mail.before"
          :disabled="waiting"
          @click="load(mail.before)"
        >
          {{ t('mail.more') }}
        </button>
      </section>
    </template>
    <div v-if="error" role="alert">
      {{ t('mail.' + error) }}
      <a
        v-if="error === 'platform'"
        href="/"
        target="_blank"
        rel="noopener noreferrer"
        >{{ t('cloud.signInPreview') }}</a
      >
      <button @click="load()">{{ t('cloud.refresh') }}</button>
    </div>
  </div>
</template>
<style scoped>
.response {
  --ink: #77442a;
  font-size: 15px;
  color: var(--ink);
  line-height: 1.6;
}
.crystal {
  --ink: #34596b;
}
.heart-of-light {
  --ink: #883951;
}
nav,
.buttons,
.sent {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
}
nav,
.entries {
  border-top: 1px solid #ae785c55;
  margin-top: 20px;
  padding-top: 16px;
}
button {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: inherit;
  background: #fffcf34d;
  border: 1px solid #ac835f80;
  border-radius: 24px;
  font: inherit;
  font-size: 14px;
  min-height: 44px;
  padding: 7px 14px;
}
button:hover {
  background: #fff6e5;
}
button.back {
  border: 0;
  padding: 0 4px;
  background: none;
}
.heading,
.scope {
  text-align: center;
}
h2 {
  font:
    600 clamp(26px, 5vmin, 38px) 'Cormorant Garamond',
    'Songti SC',
    serif;
  margin: 0 0 12px;
  outline: 0;
}
textarea,
input:not([type='checkbox']) {
  display: block;
  width: 100%;
  background: #fffbf366;
  color: #39272b;
  border: 1px solid #ac835f88;
  border-radius: 6px;
  font:
    16px/1.6 Georgia,
    'Songti SC',
    serif;
  resize: vertical;
  padding: 10px 12px;
}
input::placeholder,
textarea::placeholder {
  color: #826759;
}
small {
  display: block;
  text-align: right;
  margin: 3px 0 8px;
}
label {
  display: flex;
  align-items: start;
  margin: 12px 0;
  gap: 8px;
}
input[type='checkbox'] {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  accent-color: var(--ink);
}
button.send {
  color: #fff9ee;
  background: var(--ink);
  padding-inline: 24px;
}
form button {
  display: block;
  margin: 18px auto 0;
}
button:disabled {
  opacity: 0.58;
}
:focus-visible:not(h2) {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}
.writing {
  white-space: pre-wrap;
  font:
    18px Georgia,
    'Songti SC',
    serif;
  color: #422a2b;
}
.entries article {
  border-bottom: 1px solid #ae785c55;
  padding: 13px 0;
}
.bottle {
  filter: drop-shadow(0 0 9px #fff);
  overflow: visible;
}
.jump {
  float: right;
}
.scroll-review {
  display: none;
}
@media (orientation: landscape) and (max-height: 480px) {
  .scroll-review {
    display: inline-flex;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}
@media (max-height: 640px) {
  .response {
    font-size: 14px;
    line-height: 1.4;
  }
  .heading {
    display: flex;
    justify-content: center;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
    clear: both;
  }
  .heading h2 {
    margin: 0;
  }
  .bottle {
    width: 48px;
    height: 46px;
  }
  textarea {
    max-height: 126px;
    padding: 6px 10px;
  }
  textarea[rows='3'] {
    height: 70px;
  }
  label {
    margin: 8px 0;
  }
  form button {
    margin-top: 10px;
  }
  .scope {
    line-height: 1.4;
    margin-bottom: 8px;
  }
}
@media (max-height: 420px) and (min-width: 570px) {
  .heading {
    display: inline-flex;
    margin-left: 1em;
    vertical-align: middle;
  }
  .bottle {
    height: 40px;
  }
  textarea {
    max-height: 84px;
  }
  .scope {
    text-align: left;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .response:not(.still) .cork {
    animation: unseal 0.7s ease-out both;
  }
  @keyframes unseal {
    to {
      transform: translate(4px, -7px) rotate(-6deg);
      transform-origin: 40px 15px;
    }
  }
}
</style>
