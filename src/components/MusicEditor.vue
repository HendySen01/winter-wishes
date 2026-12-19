<script setup lang="ts">
import { AudioLines, Upload, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { rhythmMinutes } from '../music/rhythm'
import { tracks } from '../music/model'
import type { MusicSettings, TrackId } from '../music/model'
import { audioAccept, audioMinutes, audioSizeMiB } from '../music/resources'
import type { AudioIssue, LocalTrack } from '../music/resources'
import type { Playback } from '../music/player'
import AudioControls from './AudioControls.vue'

const props = defineProps<{
  music: MusicSettings
  state: Playback
  motion: boolean
  local?: LocalTrack
  busy: boolean
  issue?: AudioIssue
}>()
const emit = defineEmits<{
  change: [patch: Partial<MusicSettings>]
  motion: [enabled: boolean]
  toggle: []
  load: [file: File]
  remove: []
  reset: []
}>()
const { t } = useI18n()
const picker = ref<HTMLInputElement>()

function choose(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'local' && props.local)
    emit('change', { track: { kind: 'session', key: props.local.key } })
  else if (Object.hasOwn(tracks, value))
    emit('change', { track: { kind: 'builtin', key: value as TrackId } })
}

function load(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.[0]) emit('load', input.files[0])
  input.value = ''
}
</script>

<template>
  <fieldset class="editor-fieldset">
    <legend>{{ t('music.settings') }}</legend>
    <label class="editor-switch"
      >{{ t('music.enable') }}
      <input
        name="music-enabled"
        type="checkbox"
        role="switch"
        :checked="music.enabled"
        @change="
          emit('change', {
            enabled: ($event.target as HTMLInputElement).checked,
          })
        "
      />
    </label>
    <label class="editor-text"
      >{{ t('music.track') }}
      <select
        name="music-track"
        :value="music.track.kind === 'session' ? 'local' : music.track.key"
        @change="choose"
      >
        <option v-for="(label, key) in tracks" :key="key" :value="key">
          {{ t(label) }}
        </option>
        <option v-if="music.track.kind === 'stored'" :value="music.track.key">
          {{ t('cloud.privateTrack') }}
        </option>
        <option v-if="local" value="local">{{ local.label }}</option>
        <option
          v-else-if="music.track.kind === 'session'"
          value="local"
          disabled
        >
          {{ t('cloud.unlinked') }}
        </option>
      </select>
    </label>
    <label class="editor-switch"
      >{{ t('music.loop') }}
      <input
        name="music-loop"
        type="checkbox"
        role="switch"
        :checked="music.loop"
        @change="
          emit('change', { loop: ($event.target as HTMLInputElement).checked })
        "
      />
    </label>
    <label class="editor-switch"
      >{{ t('music.rhythm') }}
      <input
        name="music-rhythm"
        type="checkbox"
        role="switch"
        :checked="music.rhythm"
        @change="
          emit('change', {
            rhythm: ($event.target as HTMLInputElement).checked,
          })
        "
      />
    </label>
    <p v-if="music.rhythm" class="editor-hint">
      {{ t('music.rhythmHint', { minutes: rhythmMinutes }) }}
    </p>
    <div class="music-audition" v-if="music.enabled">
      <span>{{ t('music.audition') }}</span>
      <AudioControls
        :state="state"
        volume-control
        @toggle="emit('toggle')"
        @mute="emit('change', { muted: !music.muted })"
        @volume="emit('change', { volume: $event })"
      />
    </div>
    <p class="editor-hint">
      {{ t('music.localHint', { size: audioSizeMiB, minutes: audioMinutes }) }}
    </p>
    <div class="editor-photo-actions">
      <input
        ref="picker"
        type="file"
        :accept="audioAccept"
        hidden
        @change="load"
      />
      <button
        type="button"
        class="editor-button"
        :disabled="busy"
        @click="picker?.click()"
      >
        <Upload :size="15" aria-hidden="true" />{{ t('music.import') }}
      </button>
      <button
        v-if="local || music.track.kind !== 'builtin'"
        type="button"
        class="editor-button"
        :disabled="busy"
        @click="emit('remove')"
      >
        <X :size="15" aria-hidden="true" />{{
          t(music.track.kind === 'stored' ? 'cloud.unlink' : 'music.remove')
        }}
      </button>
    </div>
    <p v-if="local" class="editor-hint music-filename" dir="auto">
      <AudioLines :size="13" aria-hidden="true" /> {{ local.label }}
    </p>
    <div role="status" class="import-status">
      <p v-if="busy">{{ t('music.validating') }}</p>
      <p v-else-if="issue">{{ t('music.errors.' + issue) }}</p>
    </div>
  </fieldset>
  <fieldset class="editor-fieldset">
    <legend>{{ t('gift.opening') }}</legend>
    <label class="editor-switch"
      >{{ t('gift.animate') }}
      <input
        type="checkbox"
        role="switch"
        :checked="motion"
        @change="emit('motion', ($event.target as HTMLInputElement).checked)"
      />
    </label>
  </fieldset>
  <button
    type="button"
    class="editor-button"
    :disabled="busy"
    @click="emit('reset')"
  >
    {{ t('music.reset') }}
  </button>
</template>
