<script setup lang="ts">
import ResponsePaper from './ResponsePaper.vue'
import { mailboxKey } from '../draft/mailbox'
import type { Kind } from '../draft/interactions'
import { inject, onMounted, onUnmounted, ref } from 'vue'
import { Sparkle, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import LocaleSwitch from './LocaleSwitch.vue'
import { cardText } from '../draft/model'
import type { CardSettings } from '../draft/model'

const props = defineProps<{
  card: CardSettings
  poem: string
  theme: string
  reduced: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const mailbox = inject(mailboxKey, null)
const writing = ref<Kind>()
const { t } = useI18n()
const dialog = ref<HTMLDialogElement>()
const closeButton = ref<HTMLButtonElement>()
const closing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function close() {
  if (closing.value) return
  if (props.reduced) emit('close')
  else {
    closing.value = true
    timer = setTimeout(() => emit('close'), 180)
  }
}

function clickOutside(event: MouseEvent) {
  if (event.target === dialog.value) close()
}

onMounted(() => {
  dialog.value?.showModal()
  closeButton.value?.focus({ preventScroll: true })
})
onUnmounted(() => {
  clearTimeout(timer)
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="winter-letter"
    :class="{ 'is-closing': closing }"
    :aria-labelledby="writing ? 'response-title' : 'winter-letter-title'"
    @cancel.prevent="close"
    @keydown.esc.stop.prevent="close"
    @click="clickOutside"
  >
    <div class="letter-actions">
      <LocaleSwitch />
      <button
        ref="closeButton"
        type="button"
        autofocus
        class="editor-button editor-icon"
        :aria-label="t('gift.letter.close')"
        :title="t('gift.letter.close')"
        @click="close"
      >
        <X :size="21" aria-hidden="true" />
      </button>
    </div>
    <article class="letter-paper">
      <header
        class="letter-heading"
        v-show="!writing"
        :tabindex="mailbox ? 0 : undefined"
        :class="{ 'with-replies': mailbox }"
      >
        <Sparkle :size="24" :stroke-width="1" aria-hidden="true" />
        <h2 id="winter-letter-title" dir="auto">
          {{ cardText(card.title, t('gift.letter.title')) }}
        </h2>
        <p v-if="card.subtitle.trim()" dir="auto">{{ card.subtitle }}</p>
      </header>
      <section
        class="letter-scroll"
        :style="writing ? { gridRow: '1 / -1', paddingTop: '0' } : undefined"
        tabindex="0"
        :aria-label="t('gift.letter.text')"
      >
        <div v-show="!writing">
          <p v-if="card.recipient.trim()" class="letter-recipient" dir="auto">
            {{ t('gift.recipient', { name: card.recipient }) }}
          </p>
          <pre v-if="poem" class="poem">{{ poem }}</pre>
          <p class="letter-text" dir="auto">
            {{ cardText(card.message, t('gift.letter.defaultMessage')) }}
          </p>
          <p v-if="card.signature.trim()" class="letter-signature" dir="auto">
            {{ card.signature }}
          </p>
        </div>
        <ResponsePaper
          v-if="mailbox"
          :mailbox="mailbox"
          :theme="theme"
          :reduced="reduced"
          v-model="writing"
        />
      </section>
    </article>
  </dialog>
</template>
<style scoped>
/* Long headings must leave room to scroll to the end of a shared letter. */
.with-replies {
  max-height: 32vh;
  max-height: 32dvh;
  overflow: auto;
  scrollbar-width: thin;
}
</style>
