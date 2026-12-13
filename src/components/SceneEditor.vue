<script setup lang="ts">
import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  normalizeMagic,
  themes,
  toppers,
  type ShowSettings,
} from '../draft/model'
import type {
  SceneColor,
  SceneFlag,
  SceneNumber,
  SceneSettings,
  ThemeId,
} from '../draft/model'
import EditorRange from './EditorRange.vue'
import { resolveTemplate, templates } from '../art/templates'
import type { ArtSettings, Composition, TemplateId } from '../art/templates'

const props = defineProps<{
  scene: SceneSettings
  art: ArtSettings
  show: ShowSettings
}>()
const emit = defineEmits<{
  show: [patch: Partial<ShowSettings>]
  change: [patch: Partial<SceneSettings>]
  theme: [id: ThemeId]
  template: [id: TemplateId]
  composition: [value: Composition]
  reset: []
}>()
const titleField = ref<HTMLInputElement>()
const blessingField = ref<HTMLTextAreaElement>()
function magicText(
  key: 'title' | 'blessing',
  field: Ref<HTMLInputElement | HTMLTextAreaElement | undefined>,
) {
  return computed({
    get: () => props.show.magic[key],
    set(value: string) {
      const magic = normalizeMagic({ ...props.show.magic, [key]: value })
      if (field.value && value !== magic[key]) field.value.value = magic[key]
      emit('show', { magic })
    },
  })
}
const giftTitle = magicText('title', titleField)
const blessing = magicText('blessing', blessingField)
const { t, locale } = useI18n()
const planning = Object.values(templates).filter(
  (item) => item.status === 'planned',
)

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
    <legend>{{ t('art.template') }}</legend>
    <label
      v-for="item in Object.values(templates).filter(
        (entry) => entry.status === 'available',
      )"
      :key="item.id"
      class="template-choice"
    >
      <img :src="item.preview" alt="" width="360" height="200" loading="lazy" />
      <input
        type="radio"
        name="winter-template"
        :value="item.id"
        :checked="art.id === item.id"
        @change="emit('template', item.id)"
      />
      <span class="template-name">{{
        item.name[locale === 'zh-CN' ? 'zh-CN' : 'en']
      }}</span>
      <span class="template-description">{{
        item.description[locale === 'zh-CN' ? 'zh-CN' : 'en']
      }}</span>
    </label>
    <p v-if="planning.length" class="template-planning">
      {{
        t('art.planned', {
          names: planning
            .map((item) => item.name[locale === 'zh-CN' ? 'zh-CN' : 'en'])
            .join(t('art.separator')),
        })
      }}
    </p>
  </fieldset>
  <fieldset class="editor-fieldset">
    <legend>{{ t('art.composition') }}</legend>
    <label class="editor-text">
      <span class="visually-hidden">{{ t('art.composition') }}</span>
      <select
        name="winter-composition"
        :value="art.composition"
        @change="
          emit(
            'composition',
            ($event.target as HTMLSelectElement).value as Composition,
          )
        "
      >
        <option
          v-for="value in resolveTemplate(art).compositions"
          :key="value"
          :value="value"
        >
          {{ t('art.layouts.' + value) }}
        </option>
      </select>
    </label>
  </fieldset>
  <fieldset class="editor-fieldset">
    <legend>{{ t('art.show') }}</legend>
    <label class="editor-text"
      >{{ t('art.topper')
      }}<select
        name="topper"
        :value="show.topper"
        @change="
          emit('show', {
            topper: ($event.target as HTMLSelectElement)
              .value as ShowSettings['topper'],
          })
        "
      >
        <option v-for="id in toppers" :key="id" :value="id">
          {{ t('art.tops.' + id)
          }}{{
            id === 'auto'
              ? ' · ' + t('art.tops.' + resolveTemplate(art).topper)
              : ''
          }}
        </option>
      </select></label
    >
    <label class="show-check"
      ><input
        type="checkbox"
        name="director"
        :checked="show.director"
        @change="emit('show', { director: !show.director })"
      />{{ t('art.director') }}</label
    >
    <p class="template-planning">{{ t('art.showHint') }}</p>
  </fieldset>
  <fieldset class="editor-fieldset">
    <legend>{{ t('magic.name') }}</legend>
    <label
      v-for="key in ['trail', 'ornaments', 'gift'] as const"
      :key="key"
      class="show-check"
      ><input
        type="checkbox"
        :name="'magic-' + key"
        :checked="show.magic[key]"
        @change="
          emit('show', { magic: { ...show.magic, [key]: !show.magic[key] } })
        "
      />{{ t('magic.' + key) }}</label
    >
    <template v-if="show.magic.gift">
      <label class="editor-text"
        >{{ t('magic.title')
        }}<input
          name="magic-title"
          ref="titleField"
          v-model="giftTitle"
          :placeholder="t('magic.defaultTitle')"
      /></label>
      <label class="editor-text"
        >{{ t('magic.blessing')
        }}<textarea
          name="magic-blessing"
          ref="blessingField"
          v-model="blessing"
          rows="3"
          :placeholder="t('magic.defaultWish')"
        />
      </label>
      <p class="template-planning">{{ t('magic.hint') }}</p></template
    >
  </fieldset>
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
