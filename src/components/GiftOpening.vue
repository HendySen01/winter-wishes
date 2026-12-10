<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, Sparkle } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import LocaleSwitch from './LocaleSwitch.vue'

const props = defineProps<{
  recipient: string
  opening: boolean
  canEdit: boolean
}>()
const emit = defineEmits<{ open: []; skip: []; back: [] }>()
const { t } = useI18n()
const openButton = ref<HTMLButtonElement>()
const skipButton = ref<HTMLButtonElement>()
onMounted(() => openButton.value?.focus({ preventScroll: true }))
watch(
  () => props.opening,
  () => skipButton.value?.focus({ preventScroll: true }),
  { flush: 'post' },
)
</script>

<template>
  <section
    class="gift-gate"
    :class="{ 'is-opening': opening }"
    aria-labelledby="gift-title"
  >
    <header class="gift-masthead">
      <button
        v-if="canEdit"
        type="button"
        class="editor-button"
        @click="emit('back')"
      >
        <ArrowLeft :size="16" aria-hidden="true" />{{ t('editor.return') }}
      </button>
      <LocaleSwitch />
    </header>
    <div class="gift-content">
      <div class="gift-intro">
        <p v-if="recipient.trim()" class="gift-recipient" dir="auto">
          {{ t('gift.recipient', { name: recipient }) }}
        </p>
        <h1 id="gift-title">{{ t('gift.title') }}</h1>
        <p>{{ t('gift.intro') }}</p>
      </div>
      <button
        ref="openButton"
        type="button"
        class="gift-envelope"
        :aria-label="t('gift.open')"
        :disabled="opening"
        @click="emit('open')"
      >
        <span class="envelope-art" aria-hidden="true">
          <span class="envelope-back"></span
          ><span class="envelope-paper"></span>
          <span class="envelope-folds"></span
          ><span class="envelope-flap"></span>
          <span class="envelope-seal"
            ><Sparkle :size="23" :stroke-width="1.2"
          /></span>
        </span>
      </button>
      <div class="gift-buttons">
        <button
          v-if="opening"
          ref="skipButton"
          type="button"
          class="editor-button"
          @click="emit('skip')"
        >
          {{ t('gift.skip') }}
        </button>
        <button
          v-else
          type="button"
          class="editor-button gift-open-button"
          @click="emit('open')"
        >
          {{ t('gift.open') }}<ArrowRight :size="16" aria-hidden="true" />
        </button>
      </div>
    </div>
  </section>
</template>
