<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Eye, Trash2, Upload } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { fileMegabytes, photoLimit, pixelMegapixels } from '../memories/model'
import type { Photo } from '../memories/model'
import type { ImportIssue } from '../memories/resources'
import { memoryLimits } from '../draft/model'
import type { MemoryDraft, WishDraft } from '../draft/model'
import EditorRange from './EditorRange.vue'

const props = defineProps<{
  photos: readonly Photo[]
  memories: WishDraft['memories']
  importing: boolean
  issues: Partial<Record<ImportIssue, number>>
  added: number | null
}>()
const emit = defineEmits<{
  open: [id: string]
  load: [files: File[], replaceId?: string]
  remove: [id: string]
  clear: []
  restore: []
  move: [id: string, direction: -1 | 1]
  change: [
    id: string,
    patch: Partial<Pick<MemoryDraft, 'title' | 'caption' | 'date' | 'scale'>>,
  ]
  scale: [value: number]
  resetSizes: []
}>()
const { t } = useI18n()
const input = ref<HTMLInputElement>()
const replacement = ref<string>()
function chooseFiles(id?: string) {
  replacement.value = id
  input.value!.multiple = !id
  input.value!.click()
}
const add = ref<HTMLButtonElement>()
const list = ref<HTMLElement>()
const selectedId = ref<string>()
const selected = computed(() =>
  props.memories.items.find((item) => item.id === selectedId.value),
)
const selectedIndex = computed(() =>
  props.photos.findIndex((item) => item.id === selectedId.value),
)
const selectedPhoto = computed(() => props.photos[selectedIndex.value])

watch(
  () => props.photos,
  (photos, previous) => {
    if (!photos.some(({ id }) => id === selectedId.value)) {
      const index = Math.max(
        0,
        previous?.findIndex(({ id }) => id === selectedId.value) ?? 0,
      )
      selectedId.value = photos[Math.min(index, photos.length - 1)]?.id
    }
  },
  { immediate: true },
)

function pickFiles(event: Event) {
  const element = event.currentTarget as HTMLInputElement
  if (element.files?.length)
    emit('load', Array.from(element.files), replacement.value)
  element.value = ''
}

function photoName(photo: Photo, index: number) {
  return (
    (photo.labelKey ? t(photo.labelKey) : photo.title?.trim()) ||
    t('photos.image', { index: index + 1 })
  )
}

async function move(id: string, direction: -1 | 1) {
  emit('move', id, direction)
  await nextTick()
  if (
    selectedIndex.value + direction < 0 ||
    selectedIndex.value + direction >= props.photos.length
  ) {
    list.value
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus()
  }
}

async function removeSelected(id: string) {
  emit('remove', id)
  await nextTick()
  const thumbnail = list.value?.querySelector<HTMLButtonElement>(
    '[aria-pressed="true"]',
  )
  if (thumbnail) thumbnail.focus()
  else add.value?.focus()
}

function changeText(
  id: string,
  key: 'title' | 'caption' | 'date',
  event: Event,
) {
  emit('change', id, {
    [key]: (event.target as HTMLInputElement | HTMLTextAreaElement).value,
  })
}
</script>

<template>
  <div class="editor-memory-header">
    <span>{{
      t('photos.capacity', { count: memories.items.length, limit: photoLimit })
    }}</span>
    <input
      ref="input"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      hidden
      @change="pickFiles"
    />
    <button
      ref="add"
      type="button"
      class="editor-button"
      :disabled="importing || memories.items.length >= photoLimit"
      @click="chooseFiles()"
    >
      <Upload :size="15" aria-hidden="true" />{{ t('photos.import') }}
    </button>
  </div>
  <p class="editor-hint">{{ t('editor.privacy') }}</p>
  <div
    v-for="item in memories.items.filter(
      (item) => !photos.some((photo) => photo.id === item.id),
    )"
    :key="item.id"
    class="editor-hint"
  >
    {{
      t(item.asset.kind === 'stored' ? 'cloud.mediaMissing' : 'cloud.unlinked')
    }}
    · {{ item.title || item.caption }}
    <button
      class="editor-button"
      :disabled="importing"
      @click="chooseFiles(item.id)"
    >
      {{ t('cloud.replace') }}
    </button>
    <button
      class="editor-button"
      :disabled="importing"
      @click="emit('remove', item.id)"
    >
      {{ t('cloud.remove') }}
    </button>
  </div>
  <p class="editor-hint">
    {{ t('photos.limits', { size: fileMegabytes, pixels: pixelMegapixels }) }}
  </p>
  <div class="import-status" role="status">
    <p v-if="importing">{{ t('photos.importing') }}</p>
    <p v-else-if="added !== null">{{ t('photos.added', { count: added }) }}</p>
    <p v-for="(quantity, issue) in issues" :key="issue">
      {{ t('photos.errors.' + issue, { count: quantity }) }}
    </p>
  </div>
  <ul v-if="photos.length" ref="list" class="editor-thumbs">
    <li v-for="(photo, index) in photos" :key="photo.id">
      <button
        type="button"
        :aria-label="photoName(photo, index)"
        :aria-pressed="selectedId === photo.id"
        @click="selectedId = photo.id"
      >
        <img :src="photo.asset.thumbnail" alt="" loading="lazy" />
        <span aria-hidden="true">{{ index + 1 }}</span>
      </button>
    </li>
  </ul>
  <p v-else class="editor-hint">{{ t('photos.empty') }}</p>
  <fieldset v-if="selected && selectedPhoto" class="editor-fieldset">
    <legend>{{ photoName(selectedPhoto, selectedIndex) }}</legend>
    <div class="editor-photo-actions">
      <button
        type="button"
        class="editor-button editor-icon"
        :aria-label="t('editor.earlier')"
        :title="t('editor.earlier')"
        :disabled="importing || selectedIndex === 0"
        @click="move(selected.id, -1)"
      >
        <ArrowUp :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="editor-button editor-icon"
        :aria-label="t('editor.later')"
        :title="t('editor.later')"
        :disabled="importing || selectedIndex === photos.length - 1"
        @click="move(selected.id, 1)"
      >
        <ArrowDown :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="editor-button"
        @click="emit('open', selected.id)"
      >
        <Eye :size="16" aria-hidden="true" />{{ t('editor.viewPhoto') }}
      </button>
      <button
        type="button"
        class="editor-button"
        :disabled="importing"
        @click="chooseFiles(selected.id)"
      >
        {{ t('cloud.replace') }}
      </button>
      <button
        type="button"
        class="editor-button editor-icon"
        :aria-label="t('photos.removeCurrent')"
        :title="t('photos.removeCurrent')"
        :disabled="importing"
        @click="removeSelected(selected.id)"
      >
        <Trash2 :size="16" aria-hidden="true" />
      </button>
    </div>
    <label class="editor-text">
      {{ t('editor.photoTitle') }}
      <input
        type="text"
        name="photo-title"
        :value="selected.title"
        :maxlength="memoryLimits.title"
        @input="changeText(selected.id, 'title', $event)"
      />
    </label>
    <label class="editor-text">
      {{ t('editor.caption') }}
      <textarea
        rows="2"
        name="photo-caption"
        :value="selected.caption"
        :maxlength="memoryLimits.caption"
        @input="changeText(selected.id, 'caption', $event)"
      />
    </label>
    <label class="editor-text">
      {{ t('editor.date') }}
      <input
        type="date"
        name="photo-date"
        :value="selected.date"
        @input="changeText(selected.id, 'date', $event)"
      />
    </label>
    <EditorRange
      name="memoryScale"
      :label="t('editor.fields.memoryScale')"
      :value="selected.scale"
      suffix="%"
      @change="emit('change', selected.id, { scale: $event })"
    />
  </fieldset>
  <EditorRange
    name="photoScale"
    :label="t('editor.fields.photoScale')"
    :value="memories.scale"
    suffix="%"
    @change="emit('scale', $event)"
  />
  <div class="editor-photo-actions">
    <button
      type="button"
      class="editor-button"
      :disabled="!photos.length"
      @click="emit('resetSizes')"
    >
      {{ t('editor.resetPhotoSizes') }}
    </button>
    <button
      type="button"
      class="editor-button"
      :disabled="importing || !photos.length"
      @click="emit('clear')"
    >
      {{ t('photos.clear') }}
    </button>
    <button
      type="button"
      class="editor-button"
      :disabled="importing"
      @click="emit('restore')"
    >
      {{ t('photos.restore') }}
    </button>
  </div>
</template>
