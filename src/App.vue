<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { Hand, Mouse, Sparkle } from '@lucide/vue'
import SceneControls from './components/SceneControls.vue'
import { createWinterScene } from './scene/winterScene'
import type { WinterScene } from './scene/winterScene'

const shell = ref<HTMLElement>()
const surface = ref<HTMLDivElement>()
const rotating = ref(true)
const fullscreen = ref(false)
const expanded = ref(false)
const fullscreenSupported = ref(false)
const available = ref(false)
const message = ref('')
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
        message.value = lost
          ? 'The 3D scene paused. Reconnecting to your graphics device…'
          : ''
      },
    })
    available.value = true
  } catch (error) {
    console.warn('Winter Wishes could not start the 3D scene.', error)
    message.value =
      'The 3D scene requires WebGL 2. Try enabling hardware acceleration or opening this page in a browser with WebGL 2 support.'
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
      <div class="brand">
        <span class="brand-mark"
          ><Sparkle :size="17" :stroke-width="1.3" aria-hidden="true"
        /></span>
        <span>Winter Wishes</span>
      </div>
    </header>

    <section class="scene-frame" aria-labelledby="scene-title">
      <div class="scene-heading">
        <div class="heading-ornament" aria-hidden="true">
          <Sparkle :size="13" :stroke-width="1.2" />
        </div>
        <h1 id="scene-title">Christmas <em>Wishes</em></h1>
        <p>A little magic, just for you.</p>
      </div>

      <div
        ref="surface"
        class="scene-surface"
        :tabindex="available ? 0 : undefined"
        role="region"
        aria-label="Interactive 3D Christmas tree"
        aria-describedby="scene-help"
      ></div>
      <p v-if="message" class="scene-message" role="status">{{ message }}</p>
      <span class="frame-corner top-left" aria-hidden="true"></span>
      <span class="frame-corner top-right" aria-hidden="true"></span>
      <span class="frame-corner bottom-left" aria-hidden="true"></span>
      <span class="frame-corner bottom-right" aria-hidden="true"></span>
    </section>

    <footer class="scene-footer">
      <SceneControls
        :rotating="rotating"
        :fullscreen="fullscreen || expanded"
        :fullscreen-supported="fullscreenSupported"
        :available="available"
        @replay="scene?.replay()"
        @rotation="toggleRotation"
        @reset="scene?.resetView()"
        @fullscreen="toggleFullscreen"
      />
      <p id="scene-help" class="scene-help">
        <span class="desktop-help"
          ><Mouse :size="13" aria-hidden="true" /> Drag to rotate
          <b>·</b> Scroll to zoom</span
        >
        <span class="touch-help"
          ><Hand :size="13" aria-hidden="true" /> Swipe to rotate <b>·</b> Pinch
          to zoom</span
        >
        <span class="visually-hidden"
          >Keyboard: arrow keys to rotate, plus and minus to zoom.</span
        >
      </p>
    </footer>
  </main>
</template>
