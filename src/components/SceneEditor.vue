<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { themes } from '../draft/model'
import type {
  SceneColor,
  SceneFlag,
  SceneNumber,
  SceneSettings,
  ThemeId,
} from '../draft/model'
import EditorRange from './EditorRange.vue'

defineProps<{ scene: SceneSettings }>()
const emit = defineEmits<{
  change: [patch: Partial<SceneSettings>]
  theme: [id: ThemeId]
  reset: []
}>()
const { t } = useI18n()

const sections: {
  name: string
  flag?: SceneFlag
  colors?: SceneColor[]
  ranges: SceneNumber[]
}[] = [
  {
    name: 'tree',
    colors: ['treePrimary', 'treeSecondary'],
    ranges: ['treeScale', 'treeBrightness', 'treeDensity'],
  },
  {
    name: 'ribbon',
    flag: 'ribbonVisible',
    colors: ['ribbonColor'],
    ranges: ['ribbonBrightness', 'ribbonWidth'],
  },
  {
    name: 'snow',
    flag: 'snowVisible',
    ranges: ['snowDensity', 'snowSize', 'snowSpeed', 'snowOpacity'],
  },
  { name: 'dust', flag: 'dustVisible', ranges: ['dustBrightness'] },
  { name: 'rotation', ranges: ['rotationSpeed'] },
]
</script>

<template>
  <fieldset class="editor-fieldset">
    <legend>{{ t('editor.theme') }}</legend>
    <div class="theme-options">
      <label v-for="(theme, id) in themes" :key="id" class="theme-option">
        <input
          type="radio"
          name="winter-theme"
          :value="id"
          :checked="scene.theme === id"
          @change="emit('theme', id)"
        />
        <span class="theme-dots" aria-hidden="true"
          ><i :style="{ background: theme.treePrimary }" /><i
            :style="{ background: theme.treeSecondary }" /><i
            :style="{ background: theme.ribbonColor }"
        /></span>
        <span>{{ t('editor.themes.' + id) }}</span>
      </label>
    </div>
  </fieldset>
  <fieldset
    v-for="section in sections"
    :key="section.name"
    class="editor-fieldset"
  >
    <legend>{{ t('editor.groups.' + section.name) }}</legend>
    <label v-if="section.flag" class="editor-switch">
      <span>{{ t('editor.fields.' + section.flag) }}</span>
      <input
        type="checkbox"
        role="switch"
        :name="section.flag"
        :checked="scene[section.flag]"
        @change="
          emit('change', {
            [section.flag]: ($event.target as HTMLInputElement).checked,
          })
        "
      />
    </label>
    <label v-for="color in section.colors" :key="color" class="editor-color">
      <span>{{ t('editor.fields.' + color) }}</span>
      <input
        type="color"
        :name="color"
        :value="scene[color]"
        @input="
          emit('change', { [color]: ($event.target as HTMLInputElement).value })
        "
      />
    </label>
    <EditorRange
      v-for="key in section.ranges"
      :key="key"
      :name="key"
      :label="t('editor.fields.' + key)"
      :value="scene[key]"
      :suffix="key === 'rotationSpeed' ? undefined : '%'"
      @change="emit('change', { [key]: $event })"
    />
    <p v-if="section.name === 'rotation'" class="editor-hint">
      {{ t('editor.rotationHelp') }}
    </p>
  </fieldset>
  <button class="editor-button" type="button" @click="emit('reset')">
    {{ t('editor.resetScene') }}
  </button>
</template>
