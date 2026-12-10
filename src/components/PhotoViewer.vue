<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  Trash2,
  X,
} from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import LocaleSwitch from './LocaleSwitch.vue'
import type { Photo } from '../memories/model'

const props = defineProps<{
  photo: Photo
  index: number
  total: number
  photoList?: readonly Photo[]
  origin?: DOMRect
  reduced: boolean
  importing: boolean
  canRemove: boolean
  fullscreen: boolean
  fullscreenLabel: string
  project: (id: string) => DOMRect | undefined
}>()
const emit = defineEmits<{
  navigate: [step: number]
  select: [id: string]
  close: []
  remove: [id: string]
  fullscreen: []
}>()
const { t, locale } = useI18n()
const root = ref<HTMLElement>()
const card = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
const playing = ref(false)
const closing = ref(false)
const failed = ref(false)
const events = new AbortController()
let animation: Animation | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let touch: { id: number; x: number; y: number } | undefined

const title = computed(() =>
  props.photo.labelKey ? t(props.photo.labelKey) : props.photo.title,
)
const count = computed(() =>
  t('photos.position', { current: props.index + 1, total: props.total }),
)
const date = computed(() => {
  if (!props.photo.date) return
  const time = Date.parse(props.photo.date)
  return Number.isNaN(time)
    ? props.photo.date
    : new Intl.DateTimeFormat(locale.value, {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(time)
})

function cancelAnimation() {
  animation?.cancel()
  animation = undefined
}

function animate(origin: DOMRect | undefined, reverse = false) {
  if (props.reduced || !card.value) return
  cancelAnimation()
  const target = card.value.getBoundingClientRect()
  if (!target.width || !target.height) return
  const from = origin
    ? {
        transform: `translate(${origin.left + origin.width / 2 - target.left - target.width / 2}px, ${origin.top + origin.height / 2 - target.top - target.height / 2}px) scale(${origin.width / target.width}, ${origin.height / target.height})`,
        opacity: 1,
      }
    : { transform: 'scale(.96)', opacity: 0 }
  const to = { transform: 'none', opacity: 1 }
  const frames = reverse ? [to, from] : [from, to]
  animation = card.value.animate(frames, {
    duration: origin ? 370 : 200,
    easing: 'cubic-bezier(.22,.72,.22,1)',
    fill: reverse ? 'forwards' : 'none',
  })
  return animation.finished.catch(() => undefined)
}

async function close() {
  if (closing.value) return
  closing.value = true
  playing.value = false
  await animate(props.project(props.photo.id), true)
  emit('close')
}

function schedule() {
  clearTimeout(timer)
  if (playing.value && !closing.value && props.total > 1 && !document.hidden) {
    timer = setTimeout(() => emit('navigate', 1), 4000)
  }
}

function togglePlayback() {
  if (!closing.value && props.total > 1) playing.value = !playing.value
}

function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    void close()
  }
  if (event.key === 'Tab') {
    const buttons = root.value?.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    )
    if (!buttons?.length) return
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
  if (
    !closing.value &&
    props.total > 1 &&
    ['ArrowLeft', 'ArrowRight'].includes(event.key)
  ) {
    event.preventDefault()
    emit('navigate', event.key === 'ArrowLeft' ? -1 : 1)
  }
}

function touchStart(event: PointerEvent) {
  if (!event.isPrimary || event.pointerType !== 'touch') return
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY }
  card.value?.setPointerCapture(event.pointerId)
}

function touchEnd(event: PointerEvent) {
  if (!touch || event.pointerId !== touch.id) return
  const dx = event.clientX - touch.x
  const dy = event.clientY - touch.y
  touch = undefined
  if (
    !closing.value &&
    props.total > 1 &&
    Math.abs(dx) > 44 &&
    Math.abs(dx) > Math.abs(dy) * 1.4
  ) {
    emit('navigate', dx > 0 ? -1 : 1)
  }
}

watch([playing, () => props.photo.id, () => props.total], schedule)
watch(
  () => props.total,
  (total) => {
    if (total < 2 && playing.value) playing.value = false
    if (
      total < 2 &&
      document.activeElement instanceof HTMLButtonElement &&
      document.activeElement.disabled
    )
      closeButton.value?.focus()
  },
  { flush: 'post' },
)
watch(
  () => props.photo.id,
  () => {
    failed.value = false
    cancelAnimation()
  },
)
watch(
  () => props.reduced,
  (reduced) => {
    if (reduced) cancelAnimation()
  },
)

onMounted(async () => {
  root.value?.addEventListener('keydown', keydown, { signal: events.signal })
  window.addEventListener('resize', cancelAnimation, { signal: events.signal })
  document.addEventListener('fullscreenchange', cancelAnimation, {
    signal: events.signal,
  })
  document.addEventListener('visibilitychange', schedule, {
    signal: events.signal,
  })
  closeButton.value?.focus({ preventScroll: true })
  await nextTick()
  void animate(props.origin)
})

onUnmounted(() => {
  events.abort()
  clearTimeout(timer)
  cancelAnimation()
})
</script>

<template>
  <section
    ref="root"
    class="photo-viewer"
    :class="{ 'is-closing': closing, 'has-photo-list': photoList?.length }"
    role="dialog"
    aria-modal="true"
    :aria-label="t('photos.album')"
    @click.self="close"
  >
    <header class="photo-viewer-header">
      <LocaleSwitch />
      <button
        type="button"
        class="photo-icon"
        :aria-label="fullscreenLabel"
        :title="fullscreenLabel"
        @click="emit('fullscreen')"
      >
        <Minimize v-if="fullscreen" :size="17" aria-hidden="true" /><Maximize
          v-else
          :size="17"
          aria-hidden="true"
        />
      </button>
      <button
        ref="closeButton"
        type="button"
        class="photo-icon"
        :aria-label="t('photos.close')"
        :title="t('photos.close')"
        @click="close"
      >
        <X :size="22" aria-hidden="true" />
      </button>
    </header>
    <div class="photo-viewer-stage" @click.self="close">
      <figure
        ref="card"
        class="viewer-paper"
        @pointerdown="touchStart"
        @pointerup="touchEnd"
        @pointercancel="touch = undefined"
        @lostpointercapture="touch = undefined"
      >
        <img
          v-if="!failed"
          :key="photo.id"
          :src="photo.asset.viewer"
          :alt="title ?? t('photos.image', { index: index + 1 })"
          :width="photo.asset.width"
          :height="photo.asset.height"
          draggable="false"
          @error="failed = true"
        />
        <p v-else role="status">{{ t('photos.unreadable') }}</p>
        <figcaption v-if="title || date || photo.caption">
          <strong v-if="title">{{ title }}</strong>
          <span v-if="photo.caption">{{ photo.caption }}</span>
          <time v-if="date" :datetime="photo.date">{{ date }}</time>
        </figcaption>
      </figure>
    </div>
    <footer class="photo-viewer-nav" :aria-label="t('photos.album')">
      <button
        type="button"
        class="photo-icon"
        :disabled="total < 2"
        :aria-label="t('photos.previous')"
        :title="t('photos.previous')"
        @click="!closing && emit('navigate', -1)"
      >
        <ChevronLeft :size="21" aria-hidden="true" />
      </button>
      <span
        class="photo-viewer-count"
        :aria-live="playing ? 'off' : 'polite'"
        >{{ count }}</span
      >
      <button
        type="button"
        class="photo-icon"
        :disabled="total < 2"
        :aria-label="t('photos.next')"
        :title="t('photos.next')"
        @click="!closing && emit('navigate', 1)"
      >
        <ChevronRight :size="21" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="photo-icon photo-play"
        :disabled="total < 2"
        :aria-label="t(playing ? 'photos.pause' : 'photos.play')"
        :title="t(playing ? 'photos.pause' : 'photos.play')"
        @click="togglePlayback"
      >
        <Pause v-if="playing" :size="16" aria-hidden="true" /><Play
          v-else
          :size="16"
          aria-hidden="true"
        />
      </button>
      <button
        v-if="canRemove"
        type="button"
        class="photo-icon"
        :disabled="importing"
        :aria-label="t('photos.removeCurrent')"
        :title="t('photos.removeCurrent')"
        @click="!closing && emit('remove', photo.id)"
      >
        <Trash2 :size="16" aria-hidden="true" />
      </button>
    </footer>
    <ul
      v-if="photoList?.length"
      class="photo-viewer-list"
      :aria-label="t('photos.album')"
    >
      <li v-for="(item, photoIndex) in photoList" :key="item.id">
        <button
          type="button"
          class="photo-list-thumb"
          :aria-current="item.id === photo.id ? 'true' : undefined"
          :aria-label="t('photos.openAt', { index: photoIndex + 1 })"
          @click="!closing && emit('select', item.id)"
        >
          <img
            :src="item.asset.thumbnail"
            width="42"
            height="42"
            alt=""
            loading="lazy"
            decoding="async"
          />
        </button>
      </li>
    </ul>
  </section>
</template>
