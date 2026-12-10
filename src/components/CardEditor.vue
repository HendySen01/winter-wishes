<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { cardLimits, cardText } from '../draft/model'
import type { CardField, CardSettings } from '../draft/model'

defineProps<{ card: CardSettings }>()
const emit = defineEmits<{
  change: [field: CardField, value: string]
  reset: []
}>()
const { t } = useI18n()
const fields = ['title', 'subtitle', 'recipient', 'signature'] as const
function placeholder(field: (typeof fields)[number]) {
  if (field === 'title') return t('scene.defaultTitle')
  if (field === 'subtitle') return t('scene.subtitle')
  return undefined
}
</script>

<template>
  <div class="editor-card-fields">
    <label v-for="field in fields" :key="field" class="editor-text">
      {{ t('editor.card.' + field) }}
      <input
        type="text"
        :name="field"
        :maxlength="cardLimits[field]"
        :value="card[field]"
        :placeholder="placeholder(field)"
        @input="
          emit('change', field, ($event.target as HTMLInputElement).value)
        "
      />
    </label>
    <label class="editor-text">
      {{ t('editor.card.message') }}
      <textarea
        name="message"
        rows="4"
        :maxlength="cardLimits.message"
        :value="card.message"
        @input="
          emit(
            'change',
            'message',
            ($event.target as HTMLTextAreaElement).value,
          )
        "
      />
    </label>
  </div>
  <section
    class="editor-card-preview"
    :aria-label="t('editor.card.contentPreview')"
  >
    <h3>{{ cardText(card.title, t('scene.defaultTitle')) }}</h3>
    <p>{{ cardText(card.subtitle, t('scene.subtitle')) }}</p>
    <p v-if="card.recipient.trim()">
      {{ t('editor.card.to', { name: card.recipient }) }}
    </p>
    <p v-if="card.message.trim()" class="card-message">{{ card.message }}</p>
    <p v-if="card.signature.trim()" class="card-signature">
      {{ card.signature }}
    </p>
  </section>
  <button type="button" class="editor-button" @click="emit('reset')">
    {{ t('editor.resetCard') }}
  </button>
</template>
