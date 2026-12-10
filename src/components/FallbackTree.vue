<script setup lang="ts">
import { computed } from 'vue'
import { themes } from '../draft/model'
import type { SceneSettings } from '../draft/model'
import type { SafeBand } from '../scene/framing'

const props = defineProps<{
  band?: SafeBand
  settings: SceneSettings
  reduced: boolean
}>()
const position = computed(
  () =>
    props.band && {
      top: Math.max(0, props.band.top) + 'px',
      height: Math.max(0, props.band.bottom - props.band.top) + 'px',
      left: props.band.left === undefined ? undefined : props.band.left + 'px',
      width:
        props.band.right === undefined
          ? undefined
          : Math.max(0, props.band.right - (props.band.left ?? 0)) + 'px',
    },
)
</script>

<template>
  <div class="illustrated-stage" :style="position" aria-hidden="true">
    <svg
      class="illustrated-tree"
      :class="{ 'is-static': reduced }"
      viewBox="0 0 280 340"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid meet"
    >
      <ellipse
        cx="140"
        cy="315"
        rx="110"
        ry="12"
        :fill="settings.treeSecondary"
        opacity=".12"
      />
      <path
        d="M130 265h20v47h-20z"
        :fill="settings.treeSecondary"
        opacity=".55"
      />
      <g :fill="settings.treePrimary">
        <path
          d="M140 47C120 92 95 119 67 140q73 27 146 0c-28-21-53-48-73-93Z"
          opacity=".45"
        />
        <path
          d="M140 94C115 150 81 176 49 197q91 35 182 0c-32-21-66-47-91-103Z"
          opacity=".55"
        />
        <path
          d="M140 148C107 214 62 246 26 270q114 41 228 0c-36-24-81-56-114-122Z"
          opacity=".68"
        />
      </g>
      <path
        v-if="settings.ribbonVisible"
        d="M115 111q52 25 68 31c-12 18-85 23-100 46 32 19 123 13 132 42-5 17-80 33-165 42"
        fill="none"
        :stroke="settings.ribbonColor"
        stroke-width="4"
        stroke-linecap="round"
      />
      <g :fill="settings.treeSecondary">
        <circle cx="130" cy="91" r="3" />
        <circle cx="149" cy="126" r="4" />
        <circle cx="107" cy="155" r="4" />
        <circle cx="174" cy="179" r="5" />
        <circle cx="131" cy="199" r="5" />
        <circle cx="90" cy="229" r="4" />
        <circle cx="151" cy="257" r="5" />
        <circle cx="193" cy="234" r="4" />
        <circle cx="211" cy="272" r="5" />
        <circle cx="81" cy="266" r="5" />
      </g>
      <path
        d="m140 13 6 14 16 1-12 10 4 16-14-8-14 8 4-16-12-10 16-1Z"
        :fill="themes[settings.theme].star"
      />
    </svg>
  </div>
</template>
