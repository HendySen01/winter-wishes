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
import {
  Gift,
  Hand,
  Images,
  Mail,
  Mouse,
  Pencil,
  RotateCcw,
  Settings2,
  Sparkle,
} from '@lucide/vue'
import SceneExport from './components/SceneExport.vue'
import type { StructureCommand, StructureState } from './scene/structure'
import LocaleSwitch from './components/LocaleSwitch.vue'
import SceneControls from './components/SceneControls.vue'
import DraftEditor from './components/DraftEditor.vue'
import PhotoViewer from './components/PhotoViewer.vue'
import GiftOpening from './components/GiftOpening.vue'
import WinterLetter from './components/WinterLetter.vue'
import AudioControls from './components/AudioControls.vue'
import FallbackTree from './components/FallbackTree.vue'
import { observeSafeBand } from './scene/framing'
import type { SafeBand } from './scene/framing'
import { isQualityPreference, loadQuality, saveQuality } from './scene/quality'
import { normalizeArt, resolveTemplate, usesCinemaSplit } from './art/templates'
import type { Composition, TemplateId } from './art/templates'
import { createMusicPlayer } from './music/player'
import type { Playback } from './music/player'
import { builtinAudio, defaultMusic, normalizeMusic } from './music/model'
import type { MusicSettings } from './music/model'
import type { LocalMedia } from './draft/transfer'
import { createAudioResources } from './music/resources'
import type { LocalTrack, AudioIssue } from './music/resources'
import { nextGiftStage } from './visitor/flow'
import type { GiftStage } from './visitor/flow'
import { adjacentPhoto, photoLimit, samplePhotos } from './memories/model'
import type { Photo } from './memories/model'
import { createLocalPhotoResources } from './memories/resources'
import type { ImportIssue } from './memories/resources'
import { useLocalizedDocument } from './i18n'
import type { WinterScene, SceneSnapshot } from './scene/winterScene'
import {
  cardText,
  currentVerse,
  constrainRange,
  defaultCard,
  defaultDraft,
  defaultScene,
  memoryFromPhoto,
  moveMemory,
  normalizeDraft,
  normalizeShow,
  selectedTopper,
  type ShowSettings,
  normalizeMemory,
  normalizeScene,
  resolveMemories,
  selectTemplate,
  setCardField,
  setTheme,
  themes,
} from './draft/model'
import type {
  WishDraft,
  CardField,
  MemoryDraft,
  SceneSettings,
  ThemeId,
} from './draft/model'

const props = defineProps<{
  visitorOnly?: boolean
  confirmOpen?: () => Promise<boolean>
  initialDraft?: unknown
  resolveStoredPhoto?: (key: string) => Photo | undefined
  resolveStoredAudio?: (key: string) => string | undefined
}>()

const shell = ref<HTMLElement>()
const heading = ref<HTMLElement>()
const footer = ref<HTMLElement>()
const sceneSettings = ref<HTMLDetailsElement>()
const surface = ref<HTMLDivElement>()
const rotating = ref(true)
const fullscreen = ref(false)
const expanded = ref(false)
const fullscreenSupported = ref(false)
const available = ref(false)
const fallback = ref(false)
const renderFailed = ref(false)
const quality = ref(loadQuality())
const activeTier = ref<WinterScene['tier']>()
const fallbackReveal = ref(0)
const sceneBand = ref<SafeBand>()
const message = ref<'scene.loading' | 'scene.reconnecting' | null>(
  'scene.loading',
)
const forming = ref(false)
const structure = ref<StructureState>('whole')
function transformTree(action: StructureCommand) {
  scene?.command(action)
  if (sceneSettings.value) {
    sceneSettings.value.open = false
    sceneSettings.value.querySelector('summary')?.focus({ preventScroll: true })
  }
}
async function capture(edge: number) {
  if (!scene) throw new Error('Scene unavailable')
  return scene.capture(edge)
}
const { t } = useI18n({ useScope: 'global' })
useLocalizedDocument()
const listeners = new AbortController()
let scene: WinterScene | undefined
let snapshot: SceneSnapshot | undefined
let renderRequest = 0
const editor = ref<InstanceType<typeof DraftEditor>>()
const albumButton = ref<HTMLButtonElement>()
const editButton = ref<HTMLButtonElement>()
const mode = ref<'scene' | 'editor' | 'preview' | 'gift'>(
  props.visitorOnly ? 'gift' : 'scene',
)
const giftStage = ref<GiftStage>('sealed')
const gated = computed(
  () =>
    mode.value === 'gift' && ['sealed', 'opening'].includes(giftStage.value),
)
const visitor = computed(
  () => mode.value === 'gift' || mode.value === 'preview',
)
const canExplore = computed(
  () => mode.value !== 'gift' || giftStage.value === 'explore',
)
const draft = shallowRef(normalizeDraft(props.initialDraft))
const emit = defineEmits<{ change: [value: WishDraft] }>()
watch(draft, (value) => emit('change', value), { flush: 'sync' })
const template = computed(() => resolveTemplate(draft.value.art))
const cue = ref<import('./scene/director').Direction['cue']>('final')
const lines = ref(0)
const poem = computed(() =>
  draft.value.show.poetry ? draft.value.show.poem.trim() : '',
)
const staged = computed(
  () =>
    forming.value &&
    !fallback.value &&
    !reduced.value &&
    draft.value.show.narrative,
)
const poemPreview = computed(() => {
  if (cinemaSplit.value || stageSize.value.height > 620) return poem.value
  const rows = poem.value.split('\n')
  return (rows.find((row) => /["“”]/.test(row)) || rows[0]).trim()
})
const verse = computed(
  () => poem.value || cardText(draft.value.card.message, t('art.verse')),
)
const activeVerse = computed(() => currentVerse(verse.value, lines.value))
const composition = computed(() => draft.value.art.composition)
const stageSize = shallowRef({ width: 0, height: 0 })
const cinemaSplit = computed(() =>
  usesCinemaSplit(
    composition.value,
    stageSize.value.width,
    stageSize.value.height,
    template.value.cinema,
  ),
)
const audioResources = createAudioResources()
const localTrack = shallowRef<LocalTrack>()
const audioBusy = ref(false)
const audioIssue = ref<AudioIssue>()
const playback = shallowRef<Playback>({
  status: 'idle',
  wantsPlayback: false,
  volume: draft.value.music.volume,
  volumeAdjustable: true,
  muted: draft.value.music.muted,
})
const player = createMusicPlayer((state) => {
  playback.value = state
})
let openingTimer: ReturnType<typeof setTimeout> | undefined
let safeBand: ReturnType<typeof observeSafeBand> | undefined
const catalog = shallowRef(
  new Map(samplePhotos.map((photo) => [photo.id, photo])),
)
const photos = computed(() =>
  resolveMemories(draft.value.memories, (asset) =>
    asset.kind === 'stored'
      ? (catalog.value.get(asset.key) ?? props.resolveStoredPhoto?.(asset.key))
      : catalog.value.get(asset.key),
  ),
)
const ambientStyle = computed(() => ({
  '--scene-ambient': themes[draft.value.scene.theme].ambient,
}))
watch(
  () => draft.value.scene,
  (settings) => scene?.setSettings(settings),
)
watch(photos, (value) => scene?.setPhotos(value))
const overlay = shallowRef<
  | { kind: 'photo'; id: string; origin?: DOMRect }
  | { kind: 'letter' }
  | { kind: 'surprise'; first: boolean }
>()
const magic = computed(() => draft.value.show.magic)
const opened = ref(false)
const sparkle = ref('')
let sparkleTimer: ReturnType<typeof setTimeout> | undefined
function announce(target: 'branch' | 'top') {
  clearTimeout(sparkleTimer)
  sparkle.value = target
  sparkleTimer = setTimeout(() => (sparkle.value = ''), 1100)
}
watch(magic, (value) => {
  scene?.setMagic(value)
  if (!value.gift) opened.value = false
})
function showSurprise(dialog: HTMLDialogElement) {
  dialog.showModal()
  dialog.querySelector('h2')?.focus({ preventScroll: true })
}
function surprise(fromTree = false) {
  if (!canExplore.value || forming.value || overlay.value || !magic.value.gift)
    return
  restoreFocus = fromTree
    ? surface.value
    : (document.activeElement as HTMLElement)
  overlay.value = { kind: 'surprise', first: !opened.value }
  opened.value = true
  scene?.setViewer(true)
}
function illuminate(target: 'branch' | 'top') {
  if (!fallback.value && !reduced.value) scene?.illuminate(target)
  announce(target)
}
const viewer = computed(() =>
  overlay.value?.kind === 'photo' ? overlay.value : undefined,
)
watch(
  [gated, mode, giftStage, fallback, composition, cinemaSplit],
  async () => {
    scene?.setSealed(gated.value)
    await nextTick()
    safeBand?.read()
  },
)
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

const sceneControls = computed(() => ({
  rotating: rotating.value,
  rotationStopped: draft.value.scene.rotationSpeed === 0,
  fullscreen: fullscreen.value || expanded.value,
  fullscreenSupported: fullscreenSupported.value,
  expanded: expanded.value,
  available: available.value,
  canReplay: available.value || fallback.value,
}))
const sceneActions = {
  replay: replayScene,
  rotation: toggleRotation,
  reset: () => scene?.resetView(),
  fullscreen: toggleFullscreen,
}

function openPhoto(id: string, fromTree = false) {
  if (
    !canExplore.value ||
    overlay.value ||
    !photos.value.some((photo) => photo.id === id)
  )
    return
  const projection = scene?.projectPhoto(id)
  restoreFocus = fromTree
    ? surface.value
    : (document.activeElement as HTMLElement)
  overlay.value = {
    kind: 'photo',
    id,
    origin: fromTree ? projection : undefined,
  }
  scene?.setViewer(true, projection ? id : undefined)
}

function selectPhoto(id: string) {
  overlay.value = { kind: 'photo', id }
  scene?.setViewer(true, scene.projectPhoto(id) ? id : undefined)
}

function navigatePhoto(step: number) {
  if (!viewer.value) return
  const next = adjacentPhoto(photos.value, viewer.value.id, step)
  if (next && next.id !== viewer.value.id) selectPhoto(next.id)
}

async function closePhoto() {
  overlay.value = undefined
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
  // Preserve unresolved placeholders in album order through adds and removes.
  const resolved = new Set(previous.map((photo) => photo.id))
  const items = preserve
    ? [
        ...Array.from(existing.values()).filter(
          (item) => ids.has(item.id) || !resolved.has(item.id),
        ),
        ...next
          .filter((photo) => !existing.has(photo.id))
          .map((photo) => memoryFromPhoto(photo, position++)),
      ]
    : next.map((photo, index) => memoryFromPhoto(photo, index))
  draft.value = { ...draft.value, memories: { ...draft.value.memories, items } }
  scene?.setPhotos(photos.value)
  if (active && !ids.has(active)) {
    if (nextActive) selectPhoto(nextActive.id)
    else void closePhoto()
  }
  for (const photo of previous) if (!ids.has(photo.id)) resources.release(photo)
}

function removePhoto(id: string) {
  if (!importing.value && !photos.value.some((photo) => photo.id === id)) {
    const memories = draft.value.memories
    draft.value = {
      ...draft.value,
      memories: {
        ...memories,
        items: memories.items.filter((item) => item.id !== id),
      },
    }
    return
  }
  if (!importing.value)
    setPhotos(photos.value.filter((photo) => photo.id !== id))
}

function replacePhotos(next: readonly Photo[]) {
  if (importing.value) return
  issues.value = {}
  added.value = null
  setPhotos(next, false)
}

async function importPhotos(files: File[], replaceId?: string) {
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
      if (
        !replaceId &&
        next.length + draft.value.memories.items.length - photos.value.length >=
          photoLimit
      ) {
        failures.limit = files.length - index
        break
      }
      const result = await resources.prepare(file, order)
      if (destroyed) return
      if (typeof result === 'string')
        failures[result] = (failures[result] ?? 0) + 1
      else {
        if (replaceId) {
          const { memories } = draft.value
          const old = catalog.value.get(replaceId)
          const updated = new Map(catalog.value)
          updated.delete(replaceId)
          updated.set(result.id, result)
          catalog.value = updated
          draft.value = {
            ...draft.value,
            memories: {
              ...memories,
              items: memories.items.map((item) =>
                item.id === replaceId
                  ? {
                      ...item,
                      id: result.id,
                      asset: { kind: 'session', key: result.id },
                    }
                  : item,
              ),
            },
          }
          if (old) resources.release(old)
          added.value = 1
          return
        }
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
  if (props.visitorOnly) return
  cancelOpening()
  scene?.command('cancel')
  player.pause(true)
  configureMusic()
  mode.value = 'editor'
  await nextTick()
  editor.value?.focusHeading()
}

async function leaveEditor(next: 'scene' | 'preview') {
  player.pause(true)
  configureMusic()
  if (next === 'preview') opened.value = false
  if (next === 'preview' && forming.value) skipFormation()
  mode.value = next
  await nextTick()
  editButton.value?.focus({ preventScroll: true })
}

function patchScene(patch: Partial<SceneSettings>) {
  draft.value = {
    ...draft.value,
    scene: normalizeScene({ ...draft.value.scene, ...patch }, draft.value.art),
  }
}

function patchShow(patch: Partial<ShowSettings>) {
  const prior = draft.value.show
  const show = normalizeShow({ ...prior, ...patch })
  draft.value = { ...draft.value, show }
  if (prior.director !== show.director) scene?.setDirector(show.director)
  if (!fallback.value && prior.topper !== show.topper) void startScene()
}

function changeComposition(value: Composition) {
  draft.value = {
    ...draft.value,
    art: normalizeArt({ ...draft.value.art, composition: value }),
  }
}

function changeTemplate(id: TemplateId) {
  const previous = template.value
  draft.value = selectTemplate(draft.value, id)
  if (template.value === previous) return
  stopScene()
  snapshot = { elapsed: template.value.timeline.formation.duration }
  if (!fallback.value) void startScene()
}

function applyTheme(theme: ThemeId) {
  patchScene(setTheme(draft.value.scene, theme, draft.value.art))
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

function resetScene() {
  patchScene(defaultScene(undefined, draft.value.art))
  patchShow({ director: false, topper: 'auto' })
}
function resetCard() {
  draft.value = { ...draft.value, card: { ...defaultCard } }
  patchShow({ poetry: false, poem: '', narrative: false })
}
function resetAll() {
  if (importing.value || audioBusy.value) return
  opened.value = false
  sparkle.value = ''
  replacePhotos(samplePhotos)
  removeTrack()
  draft.value = defaultDraft()
  if (!fallback.value) {
    stopScene()
    snapshot = { elapsed: template.value.timeline.formation.duration }
    void startScene()
  }
  configureMusic()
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

let privateTrack: LocalTrack | undefined

function localFiles() {
  const files: LocalMedia[] = []
  for (const { asset } of draft.value.memories.items) {
    const photo = catalog.value.get(asset.key)
    if (asset.kind === 'session' && photo?.source === 'local')
      files.push({ key: asset.key, kind: 'photo', url: photo.asset.viewer })
  }
  const track = draft.value.music.track
  if (track.kind === 'session' && localTrack.value?.key === track.key)
    files.push({ key: track.key, kind: 'audio', url: localTrack.value.url })
  return files
}
function bindPhoto(photo: Photo, key: string) {
  resources.rekey(photo.id, key)
  const next = new Map(catalog.value)
  next.delete(photo.id)
  next.set(key, { ...photo, id: key })
  catalog.value = next
}
function uploaded(file: LocalMedia, key: string) {
  if (file.kind === 'audio' && localTrack.value?.key === file.key) {
    audioResources.rekey(file.key, key)
    privateTrack = { ...localTrack.value, key }
    localTrack.value = undefined
    patchMusic({ track: { kind: 'stored', key } })
  } else if (file.kind === 'photo') {
    const photo = catalog.value.get(file.key)
    if (!photo) return
    bindPhoto(photo, key)
    const { memories } = draft.value
    draft.value = {
      ...draft.value,
      memories: {
        ...memories,
        items: memories.items.map((item) =>
          item.id === file.key
            ? { ...item, id: key, asset: { kind: 'stored', key } }
            : item,
        ),
      },
    }
  }
}
async function restore(key: string, blob: Blob) {
  if (destroyed) return false
  const mime = blob.type.split(';')[0].trim().toLowerCase()
  if (mime === 'image/webp') {
    const photo = await resources.prepare(
      new File([blob], 'image.webp', { type: mime }),
      0,
    )
    if (typeof photo === 'string' || destroyed) return false
    bindPhoto(photo, key)
    return true
  }
  const ext: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/ogg': 'ogg',
  }
  if (!ext[mime]) return false
  const track = await audioResources.prepare(
    new File([blob], 'track.' + ext[mime], { type: mime }),
    { skipLoadProbe: true },
  )
  if (typeof track === 'string' || destroyed) return false
  audioResources.rekey(track.key, key)
  privateTrack = { ...track, key }
  configureMusic()
  return true
}
defineExpose({ localFiles, uploaded, restore })

function configureMusic() {
  const settings = draft.value.music
  const { track } = settings
  const local = localTrack.value
  const url =
    track.kind === 'builtin'
      ? builtinAudio(track.key)
      : track.kind === 'stored'
        ? privateTrack?.key === track.key
          ? privateTrack.url
          : props.resolveStoredAudio?.(track.key)
        : local?.key === track.key
          ? local.url
          : undefined
  player.configure(settings.enabled ? url : undefined, settings)
}

function patchMusic(patch: Partial<MusicSettings>) {
  if (patch.track && privateTrack && patch.track.key !== privateTrack.key) {
    audioResources.release(privateTrack)
    privateTrack = undefined
  }
  draft.value = {
    ...draft.value,
    music: normalizeMusic({ ...draft.value.music, ...patch }),
  }
  configureMusic()
}

async function importAudio(file: File) {
  if (audioBusy.value) return
  audioBusy.value = true
  audioIssue.value = undefined
  try {
    const result = await audioResources.prepare(file)
    if (destroyed) return
    if (typeof result === 'string') {
      audioIssue.value = result
      return
    }
    const previous = localTrack.value
    localTrack.value = result
    patchMusic({ track: { kind: 'session', key: result.key } })
    if (previous) audioResources.release(previous)
  } finally {
    audioBusy.value = false
  }
}

function removeTrack() {
  if (audioBusy.value) return
  const previous = localTrack.value
  localTrack.value = undefined
  audioIssue.value = undefined
  if (draft.value.music.track.kind !== 'builtin')
    patchMusic({ track: defaultMusic().track })
  if (previous) audioResources.release(previous)
}

function resetMusic() {
  removeTrack()
  patchMusic(defaultMusic())
  draft.value = { ...draft.value, opening: { motion: true } }
}

function cancelOpening() {
  clearTimeout(openingTimer)
  openingTimer = undefined
}

function startGift() {
  opened.value = false
  sparkle.value = ''
  cancelOpening()
  player.pause(true)
  configureMusic()
  giftStage.value = nextGiftStage(giftStage.value, 'restart')
  mode.value = 'gift'
  scene?.setSealed(true)
}

function finishFormation() {
  forming.value = false
  if (mode.value === 'gift')
    giftStage.value = nextGiftStage(giftStage.value, 'ready')
}

function playFallback() {
  fallbackReveal.value++
  if (snapshot) snapshot.elapsed = template.value.timeline.formation.duration
  finishFormation()
}

function revealGift(skip = false) {
  if (mode.value !== 'gift' || giftStage.value !== 'opening') return
  cancelOpening()
  giftStage.value = nextGiftStage(giftStage.value, 'reveal')
  scene?.setSealed(false)
  const immediate = skip || reduced.value
  scene?.replay(
    immediate,
    draft.value.opening.motion
      ? shell.value?.querySelector('.box-light')?.getBoundingClientRect()
      : undefined,
  )
  if (!scene)
    snapshot = {
      elapsed: immediate ? template.value.timeline.formation.duration : 0,
    }
  if (fallback.value) playFallback()
  else if (immediate) finishFormation()
  void nextTick(() => {
    safeBand?.read()
    if (fallback.value && !albumButton.value?.disabled)
      albumButton.value?.focus({ preventScroll: true })
    else surface.value?.focus({ preventScroll: true })
  })
}

const checkingOpen = ref(false)
async function openGift() {
  if (checkingOpen.value) return
  if (mode.value !== 'gift' || giftStage.value !== 'sealed') return
  if (props.confirmOpen) {
    checkingOpen.value = true
    try {
      if (!(await props.confirmOpen())) return
    } finally {
      checkingOpen.value = false
    }
  }
  giftStage.value = nextGiftStage(giftStage.value, 'open')
  if (draft.value.music.enabled) void player.play()
  if (reduced.value || !draft.value.opening.motion) revealGift()
  else openingTimer = setTimeout(revealGift, template.value.timeline.openingMs)
}

function skipFormation() {
  scene?.replay(true)
  if (!scene) snapshot = { elapsed: template.value.timeline.formation.duration }
  finishFormation()
}

function replayScene() {
  opened.value = false
  sparkle.value = ''
  if (mode.value === 'gift') {
    giftStage.value = nextGiftStage(giftStage.value, 'replay')
  }
  if (fallback.value) playFallback()
  else {
    scene?.replay(reduced.value)
    if (reduced.value) finishFormation()
  }
}

function readLetter() {
  if (!canExplore.value || overlay.value) return
  restoreFocus = document.activeElement as HTMLElement
  overlay.value = { kind: 'letter' }
  scene?.setViewer(true)
}

function closeLetter() {
  if (overlay.value?.kind === 'letter') void closePhoto()
}

function toggleRotation() {
  rotating.value = !rotating.value
  scene?.setAutoRotate(rotating.value)
}

function syncFullscreen() {
  fullscreen.value = Boolean(
    shell.value && document.fullscreenElement === shell.value,
  )
}

async function toggleFullscreen() {
  if (expanded.value) {
    expanded.value = false
    return
  }
  if (!shell.value) return
  if (fullscreen.value) {
    try {
      await document.exitFullscreen()
    } catch {
      syncFullscreen()
    }
    return
  }
  if (fullscreenSupported.value) {
    try {
      await shell.value.requestFullscreen()
      syncFullscreen()
      if (fullscreen.value) return
    } catch {
      fullscreenSupported.value = false
    }
  }
  expanded.value = true
}

function stopScene() {
  if (!scene) return
  snapshot = scene.snapshot()
  scene.dispose()
  scene = undefined
}

function useFallback(error?: unknown) {
  renderRequest++
  stopScene()
  available.value = false
  structure.value = 'whole'
  if (snapshot) snapshot.structure = undefined
  fallback.value = true
  renderFailed.value = error !== undefined
  message.value = null
  if (error !== undefined)
    console.warn('Winter Wishes switched to the illustrated scene.')
  playFallback()
}

async function startScene(recovering = false) {
  const request = ++renderRequest
  stopScene()
  available.value = false
  renderFailed.value = false
  message.value = recovering ? 'scene.reconnecting' : 'scene.loading'
  try {
    const { createWinterScene } = await import('./scene/winterScene')
    if (request !== renderRequest || destroyed || !surface.value) return
    scene = createWinterScene(surface.value, {
      template: template.value,
      topper: selectedTopper(draft.value),
      director: draft.value.show.director,
      onDirection(value) {
        cue.value = value.cue
        lines.value = value.lines
        if (surface.value && surface.value.dataset.camera !== value.owner)
          surface.value.dataset.camera = value.owner
      },
      quality: quality.value,
      snapshot:
        snapshot ??
        (canExplore.value && mode.value === 'gift'
          ? { elapsed: template.value.timeline.formation.duration }
          : undefined),
      reducedMotion: reduced.value,
      autoRotate: rotating.value,
      settings: draft.value.scene,
      photos: photos.value,
      heading: heading.value,
      magic: magic.value,
      rhythm: player.rhythm,
      onStructure(value) {
        structure.value = value
      },
      onSurprise: () => surprise(true),
      onStill: announce,
      onPhotoOpen: (id) => openPhoto(id, true),
      onContextLost() {
        available.value = false
        message.value = 'scene.reconnecting'
      },
      onContextRestored() {
        void startScene(true)
      },
      onFirstFrame() {
        available.value = true
        message.value = null
      },
      onFailure: useFallback,
      onFormationChange(value) {
        forming.value = value
        if (!value) finishFormation()
      },
    })
    scene.setSealed(gated.value)
    scene.setViewer(Boolean(overlay.value), viewer.value?.id)
    if (sceneBand.value) scene.setSafeBand(sceneBand.value)
    activeTier.value = scene.tier
    fallback.value = false
    if (!recovering || gated.value) {
      available.value = true
      message.value = null
    }
  } catch (error) {
    if (request === renderRequest && !destroyed) useFallback(error)
  }
}

function changeQuality(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (!isQualityPreference(value) || value === quality.value) return
  quality.value = value
  saveQuality(value)
  if (!fallback.value) void startScene()
}

function switchRendering() {
  sceneSettings.value?.querySelector('summary')?.focus({ preventScroll: true })
  if (fallback.value) void startScene()
  else useFallback()
}

onMounted(() => {
  if (!surface.value) return
  configureMusic()
  document.addEventListener(
    'visibilitychange',
    () => player.visible(!document.hidden),
    { signal: listeners.signal },
  )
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
      if (
        event.key !== 'Escape' ||
        overlay.value ||
        document.querySelector('dialog[open]')
      )
        return
      if (sceneSettings.value?.open) {
        sceneSettings.value.open = false
        sceneSettings.value.querySelector('summary')?.focus()
      } else if (expanded.value) expanded.value = false
      else if (mode.value === 'editor') void leaveEditor('scene')
      else if (visitor.value && !props.visitorOnly) void edit()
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
      if (event.matches && giftStage.value === 'opening') revealGift()
    },
    { signal: listeners.signal },
  )

  if (heading.value && footer.value) {
    safeBand = observeSafeBand(
      surface.value,
      heading.value,
      footer.value,
      (band, width, height) => {
        if (
          stageSize.value.width !== width ||
          stageSize.value.height !== height
        )
          stageSize.value = { width, height }
        sceneBand.value = band
        scene?.setSafeBand(band)
      },
      () => cinemaSplit.value,
    )
  }
  void startScene()
})

onUnmounted(() => {
  clearTimeout(sparkleTimer)
  destroyed = true
  listeners.abort()
  cancelOpening()
  safeBand?.dispose()
  stopScene()
  player.dispose()
  audioResources.dispose()
  resources.dispose()
})
</script>

<template>
  <main
    ref="shell"
    class="experience"
    :class="{
      expanded,
      'is-editing': mode === 'editor',
      'is-visitor': visitor,
      'cinema-split': cinemaSplit,
      'is-recovering': message === 'scene.reconnecting',
    }"
    :data-composition="composition"
    :style="ambientStyle"
  >
    <div
      class="scene-pane"
      :class="{ 'is-sealed': gated }"
      :inert="Boolean(overlay) || gated"
    >
      <header class="masthead">
        <div class="brand" lang="en">
          <span class="brand-mark"
            ><Sparkle :size="17" :stroke-width="1.3" aria-hidden="true"
          /></span>
          <span>Winter Wishes</span>
        </div>
        <slot
          v-if="!visitorOnly && mode === 'scene'"
          name="cloud"
          :busy="importing || audioBusy"
        />
        <LocaleSwitch />
      </header>

      <section class="scene-frame" aria-labelledby="scene-title">
        <div
          ref="heading"
          class="scene-heading"
          :style="{
            '--title-size': Math.min(54, stageSize.width * 0.039) + 'px',
          }"
          :data-cue="staged ? cue : undefined"
          :class="{
            'awaiting-light':
              template.timeline.opening === 'box' && !canExplore && !staged,
          }"
        >
          <h1
            v-if="draft.card.title.trim()"
            :class="{ 'long-title': draft.card.title.length > 13 }"
            id="scene-title"
            class="custom-title"
            dir="auto"
          >
            <button
              type="button"
              class="title-link"
              :title="draft.card.title"
              :aria-label="draft.card.title + ' — ' + t('gift.letter.read')"
              :disabled="!canExplore"
              @click="readLetter"
            >
              {{ draft.card.title }}
            </button>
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
          <button
            v-if="poem"
            type="button"
            class="poem scene-poem"
            :aria-label="t('art.poetry') + ' · ' + t('gift.letter.read')"
            :disabled="!canExplore"
            @click="readLetter"
          >
            {{ poemPreview }}
          </button>
          <div
            v-if="staged && (cue === 'opening' || cue === 'verse')"
            class="verse"
            :class="{ poem: cue === 'verse' && poem }"
            :key="cue"
          >
            <span v-if="cue === 'opening'">{{
              draft.card.recipient.trim()
                ? t('gift.recipient', { name: draft.card.recipient })
                : t('art.opening')
            }}</span>
            <span
              v-else
              :key="activeVerse"
              :class="{ 'second-verse': lines === 2 }"
              dir="auto"
              >{{ activeVerse }}</span
            >
          </div>
          <template v-if="cinemaSplit && (canExplore || staged)">
            <p
              v-if="draft.card.message.trim() && !poem"
              class="cinema-message"
              dir="auto"
            >
              {{ draft.card.message }}
            </p>
            <button
              type="button"
              class="editor-button cinema-letter"
              :disabled="!canExplore"
              @click="readLetter"
            >
              <Mail :size="16" aria-hidden="true" />{{ t('gift.letter.read') }}
            </button>
          </template>
        </div>

        <div
          ref="surface"
          class="scene-surface"
          :data-structure="structure"
          :class="{ 'has-fallback': fallback }"
          :tabindex="available ? 0 : -1"
          role="region"
          :aria-label="
            t(fallback ? 'quality.illustrated' : 'scene.interactive')
          "
          :aria-describedby="available ? 'scene-help' : undefined"
        >
          <FallbackTree
            v-if="fallback && !gated"
            :variant="template.fallback"
            :topper="selectedTopper(draft)"
            :key="fallbackReveal"
            :band="sceneBand"
            :settings="draft.scene"
            :reduced="reduced"
          />
        </div>
        <p
          v-if="sparkle && (reduced || fallback)"
          class="still-magic"
          role="status"
        >
          {{ t('magic.' + sparkle + 'Lit') }}
        </p>
        <p
          class="scene-message"
          :class="{
            'visually-hidden': !message,
            'recovery-notice': message === 'scene.reconnecting',
          }"
          role="status"
        >
          {{
            t(
              message ??
                (fallback
                  ? renderFailed
                    ? 'quality.failed'
                    : 'quality.illustrated'
                  : forming
                    ? 'scene.forming'
                    : 'scene.ready'),
            )
          }}
        </p>
      </section>

      <footer ref="footer" class="scene-footer">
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
            :disabled="!photos.length || !canExplore"
            @click="openPhoto(photos[0].id)"
          >
            <Images :size="16" aria-hidden="true" />
            <span>{{ t('photos.album') }}</span>
          </button>
          <button
            v-if="mode !== 'editor' && !visitorOnly"
            ref="editButton"
            type="button"
            class="editor-button"
            aria-controls="draft-editor"
            :aria-label="t(visitor ? 'editor.return' : 'editor.edit')"
            :aria-expanded="false"
            @click="edit"
          >
            <Pencil :size="15" aria-hidden="true" /><span>{{
              t(visitor ? 'editor.return' : 'editor.edit')
            }}</span>
          </button>
          <button
            v-if="mode === 'scene'"
            type="button"
            class="editor-button"
            @click="startGift"
          >
            <Gift :size="16" aria-hidden="true" />{{ t('gift.fullPreview') }}
          </button>
          <button
            v-if="
              forming &&
              !gated &&
              (template.timeline.opening === 'box' ||
                draft.show.director ||
                draft.show.narrative)
            "
            type="button"
            class="editor-button skip-formation"
            @click="skipFormation"
          >
            {{ t('gift.skip') }}
          </button>
          <button
            v-if="visitor && canExplore && !cinemaSplit"
            type="button"
            class="editor-button"
            @click="readLetter"
          >
            <Mail :size="16" aria-hidden="true" />{{ t('gift.letter.read') }}
          </button>
          <button
            v-if="mode === 'gift'"
            type="button"
            class="editor-button editor-icon"
            :title="t('gift.restart')"
            :aria-label="t('gift.restart')"
            @click="startGift"
          >
            <RotateCcw :size="15" aria-hidden="true" />
          </button>
          <details ref="sceneSettings" class="scene-settings">
            <summary
              class="editor-button editor-icon"
              :aria-label="t('quality.settings')"
              :title="t('quality.settings')"
            >
              <Settings2 :size="16" aria-hidden="true" />
            </summary>
            <div class="scene-settings-panel">
              <template
                v-if="canExplore && !forming && (available || fallback)"
              >
                <button
                  v-if="magic.gift && structure === 'whole'"
                  class="editor-button magic-open"
                  type="button"
                  @click="surprise()"
                >
                  <Gift :size="16" />{{
                    t(opened ? 'magic.again' : 'magic.open')
                  }}
                </button>
                <template v-if="magic.ornaments && structure === 'whole'">
                  <button
                    v-if="selectedTopper(draft) !== 'none'"
                    type="button"
                    class="editor-button"
                    @click="illuminate('top')"
                  >
                    {{ t('magic.top') }}
                  </button>
                  <button
                    type="button"
                    class="editor-button"
                    @click="illuminate('branch')"
                  >
                    {{ t('magic.branch') }}
                  </button>
                  <p v-if="sparkle" role="status">
                    {{ t('magic.' + sparkle + 'Lit') }}
                  </p></template
                >
                <SceneExport
                  v-if="
                    available &&
                    !fallback &&
                    canExplore &&
                    !forming &&
                    mode !== 'editor'
                  "
                  :capture="capture"
                />
                <p v-if="fallback">{{ t('capture.illustrated') }}</p>
                <p v-else-if="reduced">{{ t('magic.still') }}</p>
                <div v-else-if="mode !== 'editor'" class="structure-actions">
                  <button
                    type="button"
                    class="editor-button scatter"
                    :disabled="
                      structure === 'floating' || structure === 'scattering'
                    "
                    @click="transformTree('scatter')"
                  >
                    <Sparkle :size="15" />{{ t('magic.scatter') }}
                  </button>
                  <button
                    type="button"
                    class="editor-button gather"
                    :disabled="
                      structure === 'whole' || structure === 'gathering'
                    "
                    @click="transformTree('gather')"
                  >
                    {{ t('magic.gather') }}
                  </button>
                  <button
                    v-if="structure !== 'whole'"
                    type="button"
                    class="editor-button cancel-structure"
                    @click="transformTree('cancel')"
                  >
                    {{ t('magic.cancel') }}
                  </button>
                </div>
                <p v-if="structure !== 'whole'">{{ t('magic.suspended') }}</p>
              </template>
              <SceneControls
                class="scene-controls-compact"
                v-bind="sceneControls"
                v-on="sceneActions"
              />
              <label class="quality-field">
                {{ t('quality.label') }}
                <select :value="quality" @change="changeQuality">
                  <option value="auto">{{ t('quality.auto') }}</option>
                  <option value="ultra">{{ t('quality.ultra') }}</option>
                  <option value="standard">{{ t('quality.standard') }}</option>
                  <option value="lite">{{ t('quality.lite') }}</option>
                </select>
              </label>
              <p v-if="available && activeTier" role="status">
                {{ t('quality.active', { tier: t('quality.' + activeTier) }) }}
              </p>
              <p v-if="fallback">
                {{ t(renderFailed ? 'quality.failed' : 'quality.illustrated') }}
              </p>
              <p v-if="fallback && !visitorOnly">
                {{ t('quality.savedScene') }}
              </p>
              <button
                v-if="fallback"
                type="button"
                class="editor-button"
                :disabled="message === 'scene.loading'"
                @click="switchRendering"
              >
                {{ t('quality.retry') }}
              </button>
              <button
                v-else
                type="button"
                class="editor-button"
                @click="switchRendering"
              >
                {{ t('quality.useIllustrated') }}
              </button>
            </div>
          </details>
        </div>
        <div v-if="visitor && draft.music.enabled" class="visitor-audio">
          <AudioControls
            :state="playback"
            volume-control
            @toggle="player.toggle"
            @mute="player.mute(!playback.muted)"
            @volume="player.volume"
          />
        </div>
        <SceneControls
          class="scene-controls-inline"
          v-bind="sceneControls"
          v-on="sceneActions"
        />
        <p v-if="available" id="scene-help" class="scene-help">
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
      v-if="!visitorOnly"
      v-show="mode === 'editor'"
      ref="editor"
      :inert="Boolean(overlay)"
      :draft="draft"
      :photos="photos"
      :importing="importing"
      :issues="issues"
      :added="added"
      :playback="playback"
      :local-track="localTrack"
      :audio-busy="audioBusy"
      :audio-issue="audioIssue"
      @music="patchMusic"
      @audition="player.toggle"
      @load-audio="importAudio"
      @remove-audio="removeTrack"
      @reset-music="resetMusic"
      @motion="draft = { ...draft, opening: { motion: $event } }"
      @gift="startGift"
      @close="leaveEditor('scene')"
      @preview="leaveEditor('preview')"
      @scene="patchScene"
      @show="patchShow"
      @theme="applyTheme"
      @card="patchCard"
      @memory="changeMemory"
      @template="changeTemplate"
      @composition="changeComposition"
      @reset-scene="resetScene"
      @reset-card="resetCard"
      @reset-all="resetAll"
      @open="openPhoto"
      @load="importPhotos"
      @remove="removePhoto"
      @clear="replacePhotos([])"
      @restore="replacePhotos(samplePhotos)"
      @move="orderMemory"
      @photo-scale="scalePhotos"
      @reset-photo-sizes="resetPhotoSizes"
      ><slot name="cloud" :busy="importing || audioBusy"
    /></DraftEditor>
    <Transition name="gift-fade">
      <GiftOpening
        v-if="gated"
        :box="template.timeline.opening === 'box'"
        :class="{ 'ice-gate': template.id === 'crystal' }"
        :recipient="draft.card.recipient"
        :opening="giftStage === 'opening'"
        :can-edit="!visitorOnly"
        :disclose="!!confirmOpen"
        :checking="checkingOpen"
        @open="openGift"
        @skip="
          revealGift(
            template.timeline.opening === 'box' ||
              draft.show.director ||
              draft.show.narrative,
          )
        "
        @back="edit"
      />
    </Transition>
    <dialog
      v-if="overlay?.kind === 'surprise'"
      class="surprise"
      aria-labelledby="surprise-title"
      :class="{ 'first-reveal': overlay.first && !reduced }"
      @vue:mounted="showSurprise($event.el as HTMLDialogElement)"
      @cancel.prevent="closePhoto"
      @keydown.esc.stop.prevent="closePhoto"
    >
      <svg
        class="little-gift"
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M10 25v16h28V25M24 25v16" />
        <g class="gift-lid">
          <path d="M7 19h34v6H7zM24 19C6 19 13 3 24 19C35 3 42 19 24 19v6" />
        </g>
      </svg>
      <h2 id="surprise-title" tabindex="-1" autofocus>
        {{ cardText(magic.title, t('magic.defaultTitle')) }}
      </h2>
      <p class="wish-body" tabindex="0">
        {{ cardText(magic.blessing, t('magic.defaultWish')) }}
      </p>
      <button type="button" class="editor-button" @click="closePhoto">
        {{ t('magic.close') }}
      </button>
    </dialog>
    <WinterLetter
      v-if="overlay?.kind === 'letter'"
      :card="draft.card"
      :poem="poem"
      :theme="draft.art.id"
      :reduced="reduced"
      @close="closeLetter"
    />
    <PhotoViewer
      v-if="currentPhoto"
      :photo="currentPhoto"
      :index="currentIndex"
      :total="photos.length"
      :photo-list="fallback ? photos : undefined"
      :origin="viewer?.origin"
      :reduced="reduced"
      :importing="importing"
      :can-remove="mode === 'editor'"
      :fullscreen="fullscreen || expanded"
      :fullscreen-label="fullscreenLabel"
      :project="(id) => scene?.projectPhoto(id)"
      @close="closePhoto"
      @navigate="navigatePhoto"
      @select="selectPhoto"
      @remove="removePhoto"
      @fullscreen="toggleFullscreen"
    />
  </main>
</template>
