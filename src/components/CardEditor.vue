<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  cardLimits,
  cardText,
  poemLimit,
  normalizePoem,
  type ShowSettings,
} from '../draft/model'
import type { CardField, CardSettings } from '../draft/model'

const props = defineProps<{ card: CardSettings; show: ShowSettings }>()
const poems = [
  'while (snow.falls) {\n  kindle("一盏归家的灯")\n}',
  'if (you.areHere) {\n  winter.name = "春天"\n}',
  'today.pause()\nlet me = "慢慢来"\ntomorrow.begin(me)',
]
const emit = defineEmits<{
  show: [patch: Partial<ShowSettings>]
  change: [field: CardField, value: string]
  reset: []
}>()
const { t } = useI18n()
const poemField = ref<HTMLTextAreaElement>()
// v-model defers commits until the IME finishes composing.
const poemText = computed({
  get: () => props.show.poem,
  set(value: string) {
    const poem = normalizePoem(value)
    // At the limit the draft can be unchanged, so Vue may skip the DOM patch.
    if (value !== poem && poemField.value) poemField.value.value = poem
    emit('show', { poem })
  },
})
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
  <fieldset class="editor-fieldset">
    <legend>{{ t('art.words') }}</legend>
    <label class="show-check"
      ><input
        type="checkbox"
        name="narrative"
        :checked="show.narrative"
        @change="emit('show', { narrative: !show.narrative })"
      />{{ t('art.narrative') }}</label
    >
    <label class="show-check"
      ><input
        type="checkbox"
        name="poetry"
        :checked="show.poetry"
        @change="
          emit('show', {
            poetry: !show.poetry,
            poem: props.show.poem || poems[0],
          })
        "
      />{{ t('art.poetry') }}</label
    >
    <template v-if="show.poetry">
      <div class="poem-presets">
        <button
          v-for="(poem, i) in poems"
          :key="i"
          type="button"
          class="editor-button"
          @click="emit('show', { poem })"
        >
          {{ t('art.preset' + i) }}
        </button>
      </div>
      <label class="editor-text"
        >{{ t('art.plain')
        }}<textarea
          name="poem"
          ref="poemField"
          v-model="poemText"
          rows="5"
          aria-describedby="poem-count"
        />
        <small id="poem-count"
          >{{ Array.from(show.poem).length }} / {{ poemLimit }}
          {{ t('art.codePoints') }}</small
        >
      </label>
    </template>
  </fieldset>
  <section
    class="editor-card-preview"
    :aria-label="t('editor.card.contentPreview')"
  >
    <h3>{{ cardText(card.title, t('scene.defaultTitle')) }}</h3>
    <p>{{ cardText(card.subtitle, t('scene.subtitle')) }}</p>
    <pre v-if="show.poetry" class="poem">{{ show.poem }}</pre>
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
