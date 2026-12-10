<script setup lang="ts">
import { ref } from 'vue'
import { Images, Settings2, Upload, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { fileMegabytes, photoLimit, pixelMegapixels } from '../memories/model'
import type { Photo } from '../memories/model'
import type { ImportIssue } from '../memories/resources'

defineProps<{
  photos: readonly Photo[]
  importing: boolean
  issues: Partial<Record<ImportIssue, number>>
  added: number | null
}>()
const emit = defineEmits<{
  open: [id: string]
  load: [files: File[]]
  remove: [id: string]
  clear: []
  restore: []
}>()
const { t } = useI18n()
const expanded = ref(false)
const toggle = ref<HTMLButtonElement>()
const album = ref<HTMLButtonElement>()
const input = ref<HTMLInputElement>()
defineExpose({
  focusAlbum: () =>
    (album.value?.disabled ? toggle.value : album.value)?.focus(),
})

function change(event: Event) {
  const element = event.currentTarget as HTMLInputElement
  if (element.files?.length) emit('load', Array.from(element.files))
  element.value = ''
}

function collapse() {
  if (!expanded.value) return
  expanded.value = false
  toggle.value?.focus()
}
</script>

<template>
  <div class="photo-tools" @keydown.esc.stop="collapse">
    <aside
      v-if="expanded"
      id="photo-manager"
      class="photo-manager"
      aria-labelledby="photo-manager-title"
    >
      <header>
        <h2 id="photo-manager-title">{{ t('photos.manage') }}</h2>
        <span>{{
          t('photos.capacity', { count: photos.length, limit: photoLimit })
        }}</span>
      </header>
      <p>{{ t('photos.privacy') }}</p>
      <p class="photo-limits">
        {{
          t('photos.limits', { size: fileMegabytes, pixels: pixelMegapixels })
        }}
      </p>
      <div class="photo-manager-actions">
        <input
          ref="input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          @change="change"
        />
        <button
          type="button"
          :disabled="importing || photos.length >= photoLimit"
          @click="input?.click()"
        >
          <Upload :size="15" aria-hidden="true" />{{ t('photos.import') }}
        </button>
        <button
          type="button"
          :disabled="importing || !photos.length"
          @click="emit('clear')"
        >
          {{ t('photos.clear') }}
        </button>
        <button type="button" :disabled="importing" @click="emit('restore')">
          {{ t('photos.restore') }}
        </button>
      </div>
      <div class="import-status" role="status">
        <p v-if="importing">{{ t('photos.importing') }}</p>
        <p v-else-if="added !== null">
          {{ t('photos.added', { count: added }) }}
        </p>
        <p v-for="(quantity, issue) in issues" :key="issue">
          {{ t('photos.errors.' + issue, { count: quantity }) }}
        </p>
      </div>
      <ul v-if="photos.length" class="photo-thumbs">
        <li v-for="(photo, index) in photos" :key="photo.id">
          <button
            type="button"
            class="photo-preview"
            :aria-label="t('photos.openAt', { index: index + 1 })"
            @click="emit('open', photo.id)"
          >
            <img :src="photo.asset.thumbnail" alt="" loading="lazy" />
          </button>
          <button
            type="button"
            class="photo-delete"
            :disabled="importing"
            :aria-label="t('photos.removeAt', { index: index + 1 })"
            @click="emit('remove', photo.id)"
          >
            <X :size="15" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <p v-else class="photo-empty">{{ t('photos.empty') }}</p>
    </aside>
    <div class="photo-tools-bar">
      <button
        ref="album"
        type="button"
        :disabled="!photos.length"
        @click="emit('open', photos[0].id)"
      >
        <Images :size="16" aria-hidden="true" />{{ t('photos.album') }}
      </button>
      <button
        ref="toggle"
        type="button"
        :aria-expanded="expanded"
        :aria-controls="expanded ? 'photo-manager' : undefined"
        :aria-label="t('photos.manage')"
        :title="t('photos.manage')"
        @click="expanded = !expanded"
      >
        <Settings2 :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
