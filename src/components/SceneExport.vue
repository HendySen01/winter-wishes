<script setup lang="ts">
import { Camera, Download } from '@lucide/vue'
import { onUnmounted, ref, shallowRef, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import type { WinterScene } from '../scene/winterScene'

const props = defineProps<{ capture: WinterScene['capture'] }>()
const { t } = useI18n()
const edge = ref(1920)
const busy = ref(false)
const failed = ref(false)
const preview = shallowRef<{ url: string; width: number; height: number }>()
const dialog = ref<HTMLDialogElement>()
let disposed = false
function release() {
  if (preview.value) URL.revokeObjectURL(preview.value.url)
  preview.value = undefined
}
onUnmounted(() => {
  disposed = true
  release()
})

async function take() {
  if (busy.value || preview.value) return
  busy.value = true
  failed.value = false
  try {
    const { blob, width, height } = await props.capture(edge.value)
    if (disposed) return
    preview.value = { url: URL.createObjectURL(blob), width, height }
    await nextTick()
    if (!disposed) dialog.value?.showModal()
  } catch {
    release()
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="export-tools">
    <label
      >{{ t('capture.edge')
      }}<select v-model.number="edge" :disabled="busy">
        <option v-for="value in [1280, 1920, 2560]" :key="value" :value="value">
          {{ value }} px
        </option>
      </select></label
    >
    <button
      class="editor-button capture"
      type="button"
      :disabled="busy"
      @click="take"
    >
      <Camera :size="16" />{{ t(busy ? 'capture.busy' : 'capture.take') }}
    </button>
  </div>
  <p :role="failed ? 'alert' : undefined">
    {{ t(failed ? 'capture.failed' : 'capture.scope') }}
  </p>
  <dialog
    class="scene-export"
    ref="dialog"
    :aria-label="t('capture.take')"
    @close="release"
  >
    <template v-if="preview">
      <img :src="preview.url" :alt="t('capture.take')" />
      <p>PNG · {{ preview.width }} × {{ preview.height }} px</p>
      <p v-if="Math.max(preview.width, preview.height) < edge - 1">
        {{ t('capture.limited') }}
      </p>
      <p>{{ t('capture.save') }}</p>
      <div class="export-tools">
        <a
          class="editor-button"
          :href="preview.url"
          download="Winter-Wishes.png"
          ><Download :size="16" />{{ t('capture.download') }}</a
        >
        <button type="button" class="editor-button" @click="dialog?.close()">
          {{ t('magic.close') }}
        </button>
      </div>
    </template>
  </dialog>
</template>
