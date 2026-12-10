<script setup lang="ts">
import {
  Expand,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Sparkles,
} from '@lucide/vue'

defineProps<{
  rotating: boolean
  fullscreen: boolean
  fullscreenSupported: boolean
  available: boolean
}>()
defineEmits<{
  replay: []
  rotation: []
  reset: []
  fullscreen: []
}>()
</script>

<template>
  <div class="controls" role="group" aria-label="Scene controls">
    <button
      class="replay-button"
      type="button"
      :disabled="!available"
      title="Replay formation"
      @click="$emit('replay')"
    >
      <RotateCcw :size="16" aria-hidden="true" />
      <span>Replay</span>
    </button>
    <div class="control-divider" aria-hidden="true"></div>
    <button
      type="button"
      :disabled="!available"
      :title="rotating ? 'Pause rotation' : 'Resume rotation'"
      @click="$emit('rotation')"
    >
      <Pause v-if="rotating" :size="16" aria-hidden="true" />
      <Play v-else :size="16" aria-hidden="true" />
      <span>{{ rotating ? 'Pause' : 'Resume' }}</span>
    </button>
    <button
      type="button"
      :disabled="!available"
      title="Reset view"
      @click="$emit('reset')"
    >
      <Scan :size="16" aria-hidden="true" />
      <span>Reset view</span>
    </button>
    <button
      type="button"
      :disabled="!available"
      :title="
        fullscreen
          ? 'Exit fullscreen'
          : fullscreenSupported
            ? 'Fullscreen'
            : 'Expand scene'
      "
      @click="$emit('fullscreen')"
    >
      <Minimize v-if="fullscreen" :size="16" aria-hidden="true" />
      <Expand v-else-if="fullscreenSupported" :size="16" aria-hidden="true" />
      <Sparkles v-else :size="16" aria-hidden="true" />
      <span>{{
        fullscreen ? 'Exit' : fullscreenSupported ? 'Fullscreen' : 'Expand'
      }}</span>
    </button>
  </div>
</template>
