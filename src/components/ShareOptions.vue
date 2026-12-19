<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  localTime,
  zone,
  type Publication,
  type SharePolicy,
} from '../draft/share'
import { CloudError } from '../draft/client'
const { t } = useI18n()
const props = defineProps<{ row?: Publication; busy: boolean }>()
const fields = ref<HTMLFieldSetElement>()
const password = ref('')
const remove = ref(false)
const start = ref(localTime(props.row?.opensAt ?? null))
const end = ref(localTime(props.row?.expiresAt ?? null))
function instant(input: string, original?: string | null) {
  if (!input) return null
  if (original && input === localTime(original)) return original
  const date = new Date(input)
  if (
    !Number.isFinite(date.getTime()) ||
    localTime(date.toISOString()) !== input
  )
    throw new CloudError('badDates')
  return date.toISOString()
}
function settings(): SharePolicy {
  if (fields.value?.querySelector('input[type=datetime-local]:invalid'))
    throw new CloudError('badDates')
  if (
    !remove.value &&
    password.value &&
    (!password.value.trim() || password.value.length < 8)
  )
    throw new CloudError('shortPassword')
  const opensAt = instant(start.value, props.row?.opensAt)
  const expiresAt = instant(end.value, props.row?.expiresAt)
  if (opensAt && expiresAt && expiresAt <= opensAt)
    throw new CloudError('badDates')
  return {
    opensAt,
    expiresAt,
    password: remove.value ? null : password.value || undefined,
  }
}
defineExpose({
  settings,
  clearPassword: () => {
    password.value = ''
  },
})
</script>
<template>
  <fieldset ref="fields" :disabled="busy">
    <label
      >{{ t(row?.protected ? 'cloud.changePassword' : 'cloud.setPassword') }}
      <input
        v-model="password"
        type="password"
        name="share-password"
        autocomplete="new-password"
        :disabled="remove"
        maxlength="128"
      />
    </label>
    <label v-if="row?.protected" class="remove"
      ><input v-model="remove" type="checkbox" @change="password = ''" />{{
        t('cloud.removePassword')
      }}</label
    >
    <small>{{ t('cloud.accessNote') }}</small>
    <p>{{ t('cloud.zone', { zone }) }}</p>
    <label
      >{{ t('cloud.opens') }} · {{ t('cloud.nowDefault')
      }}<input v-model="start" type="datetime-local" name="opensAt"
    /></label>
    <label
      >{{ t('cloud.ends') }} · {{ t('cloud.foreverDefault')
      }}<input v-model="end" type="datetime-local" name="expiresAt"
    /></label>
    <small v-if="row">{{ t('cloud.changeNote') }}</small>
  </fieldset>
</template>
<style scoped>
fieldset {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
label,
p {
  display: block;
  margin: 13px 0 6px;
  line-height: 1.5;
}
input {
  display: block;
  margin: 6px 0 0;
  width: 100%;
  min-width: 0;
  min-height: 42px;
  background: #130d13aa;
  color: #fff2e4;
  border: 1px solid #785548;
  border-radius: 9px;
  font: inherit;
  font-size: 16px;
  padding: 8px;
  color-scheme: dark;
}
.remove {
  display: flex;
  align-items: center;
  gap: 8px;
}
.remove input {
  width: 18px;
  min-height: 18px;
  margin: 0;
}
small {
  color: #ebc5ac;
  display: block;
  line-height: 1.55;
  margin-bottom: 12px;
}
p {
  color: #f2be98;
}
</style>
