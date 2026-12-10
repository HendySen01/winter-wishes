<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { I18nT, useI18n } from 'vue-i18n'
import { Hand, Images, Mouse, Pencil, Sparkle } from '@lucide/vue'
import LocaleSwitch from './components/LocaleSwitch.vue'
import SceneControls from './components/SceneControls.vue'
import DraftEditor from './components/DraftEditor.vue'
import PhotoViewer from './components/PhotoViewer.vue'
import { adjacentPhoto, photoLimit, samplePhotos } from './memories/model'
import type { Photo } from './memories/model'
import { createLocalPhotoResources } from './memories/resources'
import type { ImportIssue } from './memories/resources'
import { useLocalizedDocument } from './i18n'
import { createWinterScene } from './scene/winterScene'
import type { WinterScene } from './scene/winterScene'
import {
  cardText,
  constrainRange,
  defaultCard,
  defaultDraft,
  defaultScene,
  memoryFromPhoto,
  moveMemory,
  normalizeMemory,
  normalizeScene,
  resolveMemories,
  setCardField,
  setTheme,
  themes,
} from './draft/model'
import type {
  CardField,
  MemoryDraft,
  SceneSettings,
  ThemeId,
} from './draft/model'

const shell = ref<HTMLElement>()
const surface = ref<HTMLDivElement>()
const rotating = ref(true)
const fullscreen = ref(false)
const expanded = ref(false)
const fullscreenSupported = ref(false)
const available = ref(false)
const message = ref<
  'scene.loading' | 'scene.reconnecting' | 'scene.unavailable' | null
>('scene.loading')
const forming = ref(false)
const { t } = useI18n({ useScope: 'global' })
useLocalizedDocument()
const listeners = new AbortController()
let scene: WinterScene | undefined
const editor = ref<InstanceType<typeof DraftEditor>>()
const albumButton = ref<HTMLButtonElement>()
const editButton = ref<HTMLButtonElement>()
const mode = ref<'scene' | 'editor' | 'preview'>('scene')
const draft = shallowRef(defaultDraft())
const catalog = shallowRef(
  new Map(samplePhotos.map((photo) => [photo.id, photo])),
)
const photos = computed(() =>
  resolveMemories(draft.value.memories, (asset) =>
    asset.kind === 'stored' ? undefined : catalog.value.get(asset.key),
  ),
)
const ambientStyle = computed(() => ({
  '--scene-ambient': themes[draft.value.scene.theme].ambient,
}))
const cardNote = computed(() =>
  [
    draft.value.card.recipient,
    draft.value.card.message,
    draft.value.card.signature,
  ].some((field) => field.trim()),
)
watch(
  () => draft.value.scene,
  (settings) => scene?.setSettings(settings),
)
watch(photos, (value) => scene?.setPhotos(value))
const viewer = shallowRef<{ id: string; origin?: DOMRect }>()
const currentIndex = computed(() =>
  photos.value.findIndex(({ id }) => id === viewer.value?.id),
)
const currentPhoto = computed(() => photos.value[currentIndex.value])
const reduced = ref(false)
const importing = ref(false)
const issues = ref<Partial<Record<ImportIssue, number>>>({})
const added = ref<number | null>(null)
const resources = createLocalPhotoResources()
let restoreFocus: HTMLElement | undefined
let destroyed = false
const fullscreenLabel = computed(() =>
  t(
    expanded.value
      ? 'controls.exitExpanded'
      : fullscreen.value
        ? 'controls.exitFullscreen'
        : fullscreenSupported.value
          ? 'controls.fullscreen'
          : 'controls.expandLabel',
  ),
)

function openPhoto(id: string, fromTree = false) {
  if (!photos.value.some((photo) => photo.id === id) || viewer.value) return
  const projection = scene?.projectPhoto(id)
  restoreFocus = fromTree
    ? surface.value
    : (document.activeElement as HTMLElement)
  viewer.value = { id, origin: fromTree ? projection : undefined }
  scene?.setViewer(true, projection ? id : undefined)
}

function selectPhoto(id: string) {
  viewer.value = { id }
  scene?.setViewer(true, scene.projectPhoto(id) ? id : undefined)
}

function navigatePhoto(step: number) {
  if (!viewer.value) return
  const next = adjacentPhoto(photos.value, viewer.value.id, step)
  if (next && next.id !== viewer.value.id) selectPhoto(next.id)
}

async function closePhoto() {
  viewer.value = undefined
  scene?.setViewer(false)
  await nextTick()
  if (restoreFocus?.isConnected && !restoreFocus.matches(':disabled')) {
    restoreFocus.focus({ preventScroll: true })
  } else if (!albumButton.value?.disabled) albumButton.value?.focus()
  else editButton.value?.focus()
  restoreFocus = undefined
}

function setPhotos(next: readonly Photo[], preserve = true) {
  const previous = photos.value
  const ids = new Set(next.map(({ id }) => id))
  const active = viewer.value?.id
  const nextActive =
    active && !ids.has(active)
      ? next[Math.min(currentIndex.value, next.length - 1)]
      : undefined
  const existing = new Map(
    draft.value.memories.items.map((item) => [item.id, item]),
  )
  let position =
    Math.max(-1, ...draft.value.memories.items.map((item) => item.mountOrder)) +
    1
  catalog.value = new Map(next.map((photo) => [photo.id, photo]))
  const items = next.map((photo, index) =>
    preserve
      ? (existing.get(photo.id) ?? memoryFromPhoto(photo, position++))
      : memoryFromPhoto(photo, index),
  )
  draft.value = { ...draft.value, memories: { ...draft.value.memories, items } }
  scene?.setPhotos(photos.value)
  if (active && !ids.has(active)) {
    if (nextActive) selectPhoto(nextActive.id)
    else void closePhoto()
  }
  for (const photo of previous) if (!ids.has(photo.id)) resources.release(photo)
}

function removePhoto(id: string) {
  if (!importing.value)
    setPhotos(photos.value.filter((photo) => photo.id !== id))
}

function replacePhotos(next: readonly Photo[]) {
  if (importing.value) return
  issues.value = {}
  added.value = null
  setPhotos(next, false)
}

async function importPhotos(files: File[]) {
  if (importing.value) return
  importing.value = true
  issues.value = {}
  added.value = null
  const next = [...photos.value]
  const failures: Partial<Record<ImportIssue, number>> = {}
  let order = Math.max(-1, ...next.map((photo) => photo.order)) + 1
  try {
    for (const [index, file] of files.entries()) {
      if (destroyed) return
      if (next.length >= photoLimit) {
        failures.limit = files.length - index
        break
      }
      const result = await resources.prepare(file, order)
      if (destroyed) return
      if (typeof result === 'string')
        failures[result] = (failures[result] ?? 0) + 1
      else {
        next.push(result)
        order++
      }
    }
    issues.value = failures
    added.value = next.length - photos.value.length
    setPhotos(next)
  } finally {
    importing.value = false
  }
}

async function edit() {
  mode.value = 'editor'
  await nextTick()
  editor.value?.focusHeading()
}

async function leaveEditor(next: 'scene' | 'preview') {
  mode.value = next
  await nextTick()
  editButton.value?.focus({ preventScroll: true })
}

function patchScene(patch: Partial<SceneSettings>) {
  draft.value = {
    ...draft.value,
    scene: normalizeScene({ ...draft.value.scene, ...patch }),
  }
}

function applyTheme(theme: ThemeId) {
  patchScene(setTheme(draft.value.scene, theme))
}

function patchCard(field: CardField, value: string) {
  draft.value = {
    ...draft.value,
    card: setCardField(draft.value.card, field, value),
  }
}

function changeMemory(
  id: string,
  patch: Partial<Pick<MemoryDraft, 'title' | 'caption' | 'date' | 'scale'>>,
) {
  const memories = draft.value.memories
  const items = memories.items.map((item) =>
    item.id === id ? normalizeMemory({ ...item, ...patch }) : item,
  )
  draft.value = { ...draft.value, memories: { ...memories, items } }
}

function orderMemory(id: string, direction: -1 | 1) {
  if (importing.value) return
  const memories = draft.value.memories
  const items = moveMemory(memories.items, id, direction)
  if (items !== memories.items)
    draft.value = { ...draft.value, memories: { ...memories, items } }
}

function scalePhotos(value: number) {
  draft.value = {
    ...draft.value,
    memories: {
      ...draft.value.memories,
      scale: constrainRange('photoScale', value),
    },
  }
}

function resetAll() {
  if (importing.value) return
  replacePhotos(samplePhotos)
  draft.value = defaultDraft()
}

function resetPhotoSizes() {
  const { memories } = draft.value
  draft.value = {
    ...draft.value,
    memories: {
      scale: 1,
      items: memories.items.map((item) => ({ ...item, scale: 1 })),
    },
  }
}

function toggleRotation() {
  rotating.value = !rotating.value
  scene?.setAutoRotate(rotating.value)
}

function syncFullscreen() {
  fullscreen.value = document.fullscreenElement === shell.value
}

async function toggleFullscreen() {
  if (expanded.value) {
    expanded.value = false
    return
  }
  if (!shell.value) return
  if (fullscreen.value) {
    await document.exitFullscreen()
    return
  }
  if (fullscreenSupported.value) {
    try {
      await shell.value.requestFullscreen()
      return
    } catch {
      fullscreenSupported.value = false
    }
  }
  expanded.value = true
}

onMounted(() => {
  if (!surface.value) return
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  reduced.value = media.matches
  rotating.value = !media.matches
  fullscreenSupported.value = Boolean(
    document.fullscreenEnabled && shell.value?.requestFullscreen,
  )
  document.addEventListener('fullscreenchange', syncFullscreen, {
    signal: listeners.signal,
  })
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || viewer.value) return
      if (mode.value === 'editor') void leaveEditor('scene')
      else if (mode.value === 'preview') void edit()
      else expanded.value = false
    },
    { signal: listeners.signal },
  )
  media.addEventListener(
    'change',
    (event) => {
      reduced.value = event.matches
      scene?.setReducedMotion(event.matches)
      if (event.matches && rotating.value) toggleRotation()
    },
    { signal: listeners.signal },
  )

  try {
    scene = createWinterScene(surface.value, {
      reducedMotion: media.matches,
      autoRotate: rotating.value,
      settings: draft.value.scene,
      photos: photos.value,
      onPhotoOpen: (id) => openPhoto(id, true),
      onContextChange(lost) {
        available.value = !lost
        message.value = lost ? 'scene.reconnecting' : null
      },
      onFormationChange(value) {
        forming.value = value
      },
    })
    available.value = true
    message.value = null
  } catch (error) {
    console.warn('Winter Wishes could not start the 3D scene.', error)
    message.value = 'scene.unavailable'
  }
})

onUnmounted(() => {
  destroyed = true
  listeners.abort()
  scene?.dispose()
  resources.dispose()
})
</script>

<template>
  <main
    ref="shell"
    class="experience"
    :class="{ expanded, 'is-editing': mode === 'editor' }"
    :style="ambientStyle"
  >
    <div class="scene-pane" :inert="Boolean(currentPhoto)">
      <header class="masthead">
        <div class="brand" lang="en">
          <span class="brand-mark"
            ><Sparkle :size="17" :stroke-width="1.3" aria-hidden="true"
          /></span>
          <span>Winter Wishes</span>
        </div>
        <LocaleSwitch />
      </header>

      <section class="scene-frame" aria-labelledby="scene-title">
        <div class="scene-heading">
          <h1
            v-if="draft.card.title.trim()"
            id="scene-title"
            class="custom-title"
            dir="auto"
          >
            {{ draft.card.title }}
          </h1>
          <I18nT
            v-else
            id="scene-title"
            keypath="scene.title"
            tag="h1"
            scope="global"
          >
            <template #accent
              ><em>{{ t('scene.accent') }}</em></template
            >
          </I18nT>
          <p dir="auto">
            {{ cardText(draft.card.subtitle, t('scene.subtitle')) }}
          </p>
        </div>

        <div
          ref="surface"
          class="scene-surface"
          :tabindex="available ? 0 : undefined"
          role="region"
          :aria-label="t('scene.interactive')"
          aria-describedby="scene-help"
        ></div>
        <p
          class="scene-message"
          :class="{ 'visually-hidden': !message }"
          role="status"
        >
          {{ t(message ?? (forming ? 'scene.forming' : 'scene.ready')) }}
        </p>
      </section>

      <details v-if="mode === 'preview' && cardNote" class="scene-note">
        <summary>{{ t('editor.card.note') }}</summary>
        <section class="editor-card-preview">
          <p v-if="draft.card.recipient.trim()" dir="auto">
            {{ t('editor.card.to', { name: draft.card.recipient }) }}
          </p>
          <p v-if="draft.card.message.trim()" class="card-message" dir="auto">
            {{ draft.card.message }}
          </p>
          <p
            v-if="draft.card.signature.trim()"
            class="card-signature"
            dir="auto"
          >
            {{ draft.card.signature }}
          </p>
        </section>
      </details>
      <footer class="scene-footer">
        <div
          class="scene-entries"
          role="group"
          :aria-label="t('editor.workspaceActions')"
        >
          <button
            ref="albumButton"
            type="button"
            class="editor-button"
            :aria-label="t('photos.album')"
            :title="t('photos.album')"
            :disabled="!photos.length"
            @click="openPhoto(photos[0].id)"
          >
            <Images :size="16" aria-hidden="true" />
            <span>{{ t('photos.album') }}</span>
          </button>
          <button
            v-if="mode !== 'editor'"
            ref="editButton"
            type="button"
            class="editor-button"
            aria-controls="draft-editor"
            :aria-expanded="false"
            @click="edit"
          >
            <Pencil :size="15" aria-hidden="true" />{{
              t(mode === 'preview' ? 'editor.return' : 'editor.edit')
            }}
          </button>
        </div>
        <SceneControls
          :rotating="rotating"
          :rotation-stopped="draft.scene.rotationSpeed === 0"
          :fullscreen="fullscreen || expanded"
          :fullscreen-supported="fullscreenSupported"
          :expanded="expanded"
          :available="available"
          @replay="scene?.replay()"
          @rotation="toggleRotation"
          @reset="scene?.resetView()"
          @fullscreen="toggleFullscreen"
        />
        <p id="scene-help" class="scene-help">
          <span class="desktop-help"
            ><Mouse :size="13" aria-hidden="true" /> {{ t('help.drag') }}
            <b aria-hidden="true">·</b> {{ t('help.scroll') }}</span
          >
          <span class="touch-help"
            ><Hand :size="13" aria-hidden="true" /> {{ t('help.swipe') }}
            <b aria-hidden="true">·</b> {{ t('help.pinch') }}</span
          >
          <span class="visually-hidden">{{ t('help.keyboard') }}</span>
        </p>
      </footer>
    </div>
    <DraftEditor
      v-show="mode === 'editor'"
      ref="editor"
      :inert="Boolean(currentPhoto)"
      :draft="draft"
      :photos="photos"
      :importing="importing"
      :issues="issues"
      :added="added"
      @close="leaveEditor('scene')"
      @preview="leaveEditor('preview')"
      @scene="patchScene"
      @theme="applyTheme"
      @card="patchCard"
      @memory="changeMemory"
      @reset-scene="patchScene(defaultScene())"
      @reset-card="draft = { ...draft, card: { ...defaultCard } }"
      @reset-all="resetAll"
      @open="openPhoto"
      @load="importPhotos"
      @remove="removePhoto"
      @clear="replacePhotos([])"
      @restore="replacePhotos(samplePhotos)"
      @move="orderMemory"
      @photo-scale="scalePhotos"
      @reset-photo-sizes="resetPhotoSizes"
    />
    <PhotoViewer
      v-if="currentPhoto"
      :photo="currentPhoto"
      :index="currentIndex"
      :total="photos.length"
      :origin="viewer?.origin"
      :reduced="reduced"
      :importing="importing"
      :can-remove="mode === 'editor'"
      :fullscreen="fullscreen || expanded"
      :fullscreen-label="fullscreenLabel"
      :project="(id) => scene?.projectPhoto(id)"
      @close="closePhoto"
      @navigate="navigatePhoto"
      @remove="removePhoto"
      @fullscreen="toggleFullscreen"
    />
  </main>
</template>
