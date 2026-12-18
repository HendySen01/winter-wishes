<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { Eye, Gift, RotateCcw, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type {
  CardField,
  MemoryDraft,
  SceneSettings,
  ThemeId,
  WishDraft,
} from '../draft/model'
import type { Photo } from '../memories/model'
import type { ImportIssue } from '../memories/resources'
import CardEditor from './CardEditor.vue'
import PhotoTools from './PhotoTools.vue'
import SceneEditor from './SceneEditor.vue'
import type { Composition, TemplateId } from '../art/templates'
import MusicEditor from './MusicEditor.vue'
import type { MusicSettings } from '../music/model'
import type { Playback } from '../music/player'
import type { LocalTrack, AudioIssue } from '../music/resources'

defineProps<{
  draft: WishDraft
  photos: readonly Photo[]
  importing: boolean
  issues: Partial<Record<ImportIssue, number>>
  added: number | null
  playback: Playback
  localTrack?: LocalTrack
  audioBusy: boolean
  audioIssue?: AudioIssue
}>()
const emit = defineEmits<{
  close: []
  preview: []
  gift: []
  music: [patch: Partial<MusicSettings>]
  show: [patch: Partial<WishDraft['show']>]
  motion: [enabled: boolean]
  audition: []
  loadAudio: [file: File]
  removeAudio: []
  resetMusic: []
  scene: [patch: Partial<SceneSettings>]
  theme: [id: ThemeId]
  template: [id: TemplateId]
  composition: [value: Composition]
  resetScene: []
  resetCard: []
  resetAll: []
  card: [field: CardField, value: string]
  open: [id: string]
  load: [files: File[], replaceId?: string]
  remove: [id: string]
  clear: []
  restore: []
  move: [id: string, direction: -1 | 1]
  memory: [
    id: string,
    patch: Partial<Pick<MemoryDraft, 'title' | 'caption' | 'date' | 'scale'>>,
  ]
  photoScale: [value: number]
  resetPhotoSizes: []
}>()
const { t } = useI18n()
const tabs = ['scene', 'memories', 'card', 'music'] as const
const tab = ref<(typeof tabs)[number]>('scene')
const heading = ref<HTMLElement>()
const contents = ref<HTMLElement>()
const tablist = ref<HTMLElement>()
const confirmReset = ref(false)
const keep = ref<HTMLButtonElement>()
const reset = ref<HTMLButtonElement>()

defineExpose({ focusHeading: () => heading.value?.focus() })
watch(tab, () => {
  contents.value?.scrollTo(0, 0)
})

function switchTab(event: KeyboardEvent) {
  const index = tabs.indexOf(tab.value)
  const next = {
    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  tab.value = tabs[next]
  tablist.value?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
}

async function cancelReset() {
  confirmReset.value = false
  await nextTick()
  reset.value?.focus()
}

async function askReset() {
  confirmReset.value = true
  await nextTick()
  keep.value?.focus()
}

function applyReset() {
  emit('resetAll')
  void cancelReset()
}

function escape(event: KeyboardEvent) {
  event.stopPropagation()
  if (confirmReset.value) void cancelReset()
  else emit('close')
}
</script>

<template>
  <aside
    id="draft-editor"
    class="draft-editor"
    aria-labelledby="editor-heading"
    @keydown.esc="escape"
  >
    <header class="editor-heading">
      <h2 id="editor-heading" ref="heading" tabindex="-1">
        {{ t('editor.heading') }}
      </h2>
      <slot />
      <button
        type="button"
        class="editor-button editor-icon"
        :aria-label="t('editor.close')"
        :title="t('editor.close')"
        @click="emit('close')"
      >
        <X :size="19" aria-hidden="true" />
      </button>
    </header>
    <div
      ref="tablist"
      class="editor-tabs"
      role="tablist"
      :aria-label="t('editor.heading')"
      @keydown="switchTab"
    >
      <button
        v-for="key in tabs"
        :id="'editor-tab-' + key"
        :key="key"
        type="button"
        role="tab"
        :aria-controls="'editor-panel-' + key"
        :aria-selected="key === tab"
        :tabindex="key === tab ? 0 : -1"
        @click="tab = key"
      >
        {{ t('editor.tabs.' + key) }}
      </button>
    </div>
    <div ref="contents" class="editor-scroll">
      <section
        id="editor-panel-scene"
        role="tabpanel"
        aria-labelledby="editor-tab-scene"
        v-show="tab === 'scene'"
      >
        <SceneEditor
          :scene="draft.scene"
          :show="draft.show"
          @show="emit('show', $event)"
          :art="draft.art"
          @change="emit('scene', $event)"
          @theme="emit('theme', $event)"
          @template="emit('template', $event)"
          @composition="emit('composition', $event)"
          @reset="emit('resetScene')"
        />
      </section>
      <section
        id="editor-panel-memories"
        role="tabpanel"
        aria-labelledby="editor-tab-memories"
        v-show="tab === 'memories'"
      >
        <PhotoTools
          :photos="photos"
          :memories="draft.memories"
          :importing="importing"
          :issues="issues"
          :added="added"
          @open="emit('open', $event)"
          @load="(files, id) => emit('load', files, id)"
          @remove="emit('remove', $event)"
          @clear="emit('clear')"
          @restore="emit('restore')"
          @move="(id, direction) => emit('move', id, direction)"
          @change="(id, patch) => emit('memory', id, patch)"
          @scale="emit('photoScale', $event)"
          @reset-sizes="emit('resetPhotoSizes')"
        />
      </section>
      <section
        id="editor-panel-card"
        role="tabpanel"
        aria-labelledby="editor-tab-card"
        v-show="tab === 'card'"
      >
        <CardEditor
          :show="draft.show"
          @show="emit('show', $event)"
          :card="draft.card"
          @change="(field, value) => emit('card', field, value)"
          @reset="emit('resetCard')"
        />
      </section>
      <section
        id="editor-panel-music"
        role="tabpanel"
        aria-labelledby="editor-tab-music"
        v-show="tab === 'music'"
      >
        <MusicEditor
          :music="draft.music"
          :state="playback"
          :motion="draft.opening.motion"
          :local="localTrack"
          :busy="audioBusy"
          :issue="audioIssue"
          @change="emit('music', $event)"
          @motion="emit('motion', $event)"
          @toggle="emit('audition')"
          @load="emit('loadAudio', $event)"
          @remove="emit('removeAudio')"
          @reset="emit('resetMusic')"
        />
      </section>
    </div>
    <footer class="editor-footer">
      <div v-if="confirmReset" class="editor-reset">
        <p role="alert">{{ t('editor.resetWarning') }}</p>
        <div>
          <button
            ref="keep"
            type="button"
            class="editor-button"
            @click="cancelReset"
          >
            {{ t('editor.keepEditing') }}
          </button>
          <button
            type="button"
            class="editor-button"
            :disabled="importing || audioBusy"
            @click="applyReset"
          >
            {{ t('editor.resetAll') }}
          </button>
        </div>
      </div>
      <template v-else>
        <button
          ref="reset"
          type="button"
          class="editor-button"
          :disabled="importing || audioBusy"
          @click="askReset"
        >
          <RotateCcw :size="15" aria-hidden="true" />{{ t('editor.resetAll') }}
        </button>
        <button type="button" class="editor-button" @click="emit('preview')">
          <Eye :size="16" aria-hidden="true" />{{ t('gift.quickPreview') }}
        </button>
        <button
          type="button"
          class="editor-button editor-primary"
          :disabled="importing || audioBusy"
          @click="emit('gift')"
        >
          <Gift :size="15" aria-hidden="true" />{{ t('gift.fullPreview') }}
        </button>
      </template>
    </footer>
  </aside>
</template>
