<script setup lang="ts">
import { Pause, Play, Volume2, VolumeX } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { Playback } from '../music/player'

defineProps<{ state: Playback; volumeControl?: boolean }>()
const emit = defineEmits<{ toggle: []; mute: []; volume: [value: number] }>()
const { t } = useI18n()
</script>

<template>
  <div class="audio-controls" role="group" :aria-label="t('music.controls')">
    <button
      type="button"
      class="editor-button editor-icon"
      :title="t(state.wantsPlayback ? 'music.pause' : 'music.play')"
      :aria-label="t(state.wantsPlayback ? 'music.pause' : 'music.play')"
      @click="emit('toggle')"
    >
      <Pause v-if="state.wantsPlayback" :size="16" aria-hidden="true" /><Play
        v-else
        :size="16"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      class="editor-button editor-icon"
      :title="t(state.muted ? 'music.unmute' : 'music.mute')"
      :aria-label="t(state.muted ? 'music.unmute' : 'music.mute')"
      @click="emit('mute')"
    >
      <VolumeX v-if="state.muted" :size="16" aria-hidden="true" /><Volume2
        v-else
        :size="16"
        aria-hidden="true"
      />
    </button>
    <label v-if="volumeControl && state.volumeAdjustable" class="audio-volume">
      <span class="visually-hidden">{{ t('music.volume') }}</span>
      <input
        type="range"
        min="0"
        max="1"
        step=".01"
        :value="state.volume"
        @input="
          emit('volume', ($event.target as HTMLInputElement).valueAsNumber)
        "
      />
    </label>
    <span v-else-if="volumeControl" class="audio-status">{{
      t('music.deviceVolume')
    }}</span>
    <p
      class="audio-status"
      :class="{
        'visually-hidden': !['loading', 'blocked', 'unavailable'].includes(
          state.status,
        ),
      }"
      role="status"
    >
      {{ t('music.status.' + state.status) }}
    </p>
  </div>
</template>
