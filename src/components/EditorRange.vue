<script setup lang="ts">
import { ranges } from '../draft/model'
import type { RangeKey } from '../draft/model'

defineProps<{ name: RangeKey; label: string; value: number; suffix?: string }>()
defineEmits<{ change: [value: number] }>()
</script>

<template>
  <label class="editor-range">
    <span>{{ label }}</span>
    <output aria-hidden="true"
      >{{
        suffix === '%'
          ? Math.round(value * 100)
          : Math.round(value * 100) / 100
      }}{{ suffix }}</output
    >
    <input
      type="range"
      :name="name"
      :min="ranges[name][0]"
      :max="ranges[name][1]"
      :step="ranges[name][2]"
      :value="value"
      @input="
        $emit('change', ($event.target as HTMLInputElement).valueAsNumber)
      "
    />
  </label>
</template>
