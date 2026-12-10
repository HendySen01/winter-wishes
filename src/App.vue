<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'
import { Hand, Mouse, Sparkle } from '@lucide/vue'
import LocaleSwitch from './components/LocaleSwitch.vue'
import SceneControls from './components/SceneControls.vue'
import { useLocalizedDocument } from './i18n'
import { createWinterScene } from './scene/winterScene'
import type { WinterScene } from './scene/winterScene'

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
      if (event.key === 'Escape') expanded.value = false
    },
    { signal: listeners.signal },
  )
  media.addEventListener(
    'change',
    (event) => {
      scene?.setReducedMotion(event.matches)
      if (event.matches && rotating.value) toggleRotation()
    },
    { signal: listeners.signal },
  )

  try {
    scene = createWinterScene(surface.value, {
      reducedMotion: media.matches,
      autoRotate: rotating.value,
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
  listeners.abort()
  scene?.dispose()
})
</script>

<template>
  <main ref="shell" class="experience" :class="{ expanded }">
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
        <I18nT id="scene-title" keypath="scene.title" tag="h1" scope="global">
          <template #accent
            ><em>{{ t('scene.accent') }}</em></template
          >
        </I18nT>
        <p>{{ t('scene.subtitle') }}</p>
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

    <footer class="scene-footer">
      <SceneControls
        :rotating="rotating"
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
  </main>
</template>
