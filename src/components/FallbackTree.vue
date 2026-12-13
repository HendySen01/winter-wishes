<script setup lang="ts">
import { computed } from 'vue'
import { themes } from '../draft/model'
import type { SceneSettings } from '../draft/model'
import type { SafeBand } from '../scene/framing'
import type { AvailableTemplate } from '../art/templates'

const props = defineProps<{
  topper: import('../draft/model').TopperId
  variant: AvailableTemplate['fallback']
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
      <g v-if="variant === 'crystal-illustration'" :fill="settings.treePrimary">
        <g
          v-for="i in 11"
          :key="i"
          :transform="`translate(140 ${31 + i * 22}) scale(${0.26 + 0.072 * i} .83)`"
        >
          <g
            v-for="j in 15"
            :key="j"
            :transform="`rotate(${(j - 8) * 10 + Math.sin(i * j) * 4}) scale(${0.75 + 0.15 * Math.cos(i * j)} ${0.84 + 0.14 * Math.sin(i + j)})`"
          >
            <path
              d="M0 -16L-11 26 -6 57 0 109 10 45 8 19Z"
              :opacity="0.42 + 0.22 * Math.sin(i * j)"
            />
            <path
              d="M0 -16L-11 26 3 48 0 109 10 45Z"
              :fill="settings.treeSecondary"
              opacity=".68"
            />
            <path d="M-11 26L3 48 0 109Z" fill="#837fce" opacity=".58" />
          </g>
        </g>
      </g>
      <g
        v-else-if="variant === 'heart-illustration'"
        :fill="settings.treePrimary"
      >
        <g
          v-for="i in 9"
          :key="i"
          :transform="
            'translate(140 ' +
            (33 + i * 25) +
            ') scale(' +
            (0.11 + i * 0.101) +
            ' .74)'
          "
        >
          <path
            d="M0 -36 Q-38 24 -105 35 Q-92 44 -70 42 L-81 49 Q-36 51 0 31 Q36 51 81 49 L70 42 Q92 44 105 35 Q38 24 0 -36"
            :opacity="0.25 + i * 0.05"
          />
          <path
            d="M-98 37 Q-45 39 0 9 Q45 39 98 37"
            fill="none"
            :stroke="settings.treeSecondary"
            opacity=".62"
          />
          <circle
            v-for="j in 17"
            :key="j"
            :cx="(j - 9) * 10"
            :cy="Math.abs(j - 9) * 4 + 10 * Math.sin(j * i)"
            :r="j % 4 === 0 ? 2.6 : 1.2"
            :fill="settings.treeSecondary"
          />
        </g>
      </g>
      <g v-else :fill="settings.treePrimary">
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
      <g
        v-if="topper === 'snowflake'"
        transform="translate(140 34)"
        :fill="settings.treeSecondary"
      >
        <path
          v-for="i in 6"
          :key="i"
          :transform="`rotate(${60 * i})`"
          d="M0 0 -2 -9 -8 -16 -2 -13 0 -24 2 -13 8 -16 2 -9Z"
        />
      </g>
      <path
        v-else-if="topper === 'heart'"
        d="M140 56 C127 45 108 30 119 19 Q129 9 140 22 Q151 9 161 19 C172 30 153 45 140 56"
        :stroke="settings.treeSecondary"
        :fill="settings.treePrimary"
        style="filter: drop-shadow(0 0 6px #ff89ae)"
      />
      <path
        v-else-if="topper === 'open-star'"
        d="m140 13 6 14 16 1-12 10 4 16-14-8-14 8 4-16-12-10 16-1Z"
        fill="none"
        :stroke="themes[settings.theme].star"
        stroke-width="3"
      />
    </svg>
  </div>
</template>
