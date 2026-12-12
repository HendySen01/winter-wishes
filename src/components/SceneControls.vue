<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Expand,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Sparkles,
} from '@lucide/vue'

const props = defineProps<{
  rotating: boolean
  rotationStopped: boolean
  fullscreen: boolean
  fullscreenSupported: boolean
  expanded: boolean
  available: boolean
  canReplay: boolean
}>()
defineEmits<{
  replay: []
  rotation: []
  reset: []
  fullscreen: []
}>()

const { t } = useI18n({ useScope: 'global' })
const fullscreenLabel = computed(() => {
  if (props.expanded) return t('controls.exitExpanded')
  if (props.fullscreen) return t('controls.exitFullscreen')
  return t(
    props.fullscreenSupported ? 'controls.fullscreen' : 'controls.expandLabel',
  )
})
</script>

<template>
  <div class="controls" role="group" :aria-label="t('controls.label')">
    <button
      class="replay-button"
      type="button"
      :disabled="!canReplay"
      :title="t('controls.replayLabel')"
      :aria-label="t('controls.replayLabel')"
      @click="$emit('replay')"
    >
      <RotateCcw :size="16" aria-hidden="true" />
      <span>{{ t('controls.replay') }}</span>
    </button>
    <div class="control-divider" aria-hidden="true"></div>
    <button
      type="button"
      :disabled="!available || rotationStopped"
      :title="
        t(
          rotationStopped
            ? 'editor.rotationStopped'
            : rotating
              ? 'controls.pauseLabel'
              : 'controls.resumeLabel',
        )
      "
      :aria-label="
        t(
          rotationStopped
            ? 'editor.rotationStopped'
            : rotating
              ? 'controls.pauseLabel'
              : 'controls.resumeLabel',
        )
      "
      @click="$emit('rotation')"
    >
      <Pause
        v-if="rotating && !rotationStopped"
        :size="16"
        aria-hidden="true"
      />
      <Play v-else :size="16" aria-hidden="true" />
      <span>{{
        t(
          rotationStopped
            ? 'editor.stopped'
            : rotating
              ? 'controls.pause'
              : 'controls.resume',
        )
      }}</span>
    </button>
    <button
      type="button"
      :disabled="!available"
      :title="t('controls.reset')"
      :aria-label="t('controls.reset')"
      @click="$emit('reset')"
    >
      <Scan :size="16" aria-hidden="true" />
      <span>{{ t('controls.reset') }}</span>
    </button>
    <button
      type="button"
      :title="fullscreenLabel"
      :aria-label="fullscreenLabel"
      @click="$emit('fullscreen')"
    >
      <Minimize v-if="fullscreen" :size="16" aria-hidden="true" />
      <Expand v-else-if="fullscreenSupported" :size="16" aria-hidden="true" />
      <Sparkles v-else :size="16" aria-hidden="true" />
      <span>{{
        t(
          fullscreen
            ? 'controls.exitShort'
            : fullscreenSupported
              ? 'controls.fullscreen'
              : 'controls.expand',
        )
      }}</span>
    </button>
  </div>
</template>
