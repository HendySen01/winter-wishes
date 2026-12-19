<script setup lang="ts">
import { ref, shallowRef, nextTick, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { availableTemplate } from './art/templates'
import { normalizeDraft, type WishDraft } from './draft/model'
import type { GiftSnapshot } from './draft/cloud'
import { transfer } from './draft/transfer'
import { CloudError } from './draft/client'
import App from './App.vue'
const props = defineProps<{ credential: string }>()
const { t } = useI18n()
const app = shallowRef<InstanceType<typeof App>>()
const draft = shallowRef<WishDraft>()
const status = ref('loading')
const progress = ref('')
let controller: AbortController
onUnmounted(() => controller.abort())
async function load() {
  controller = new AbortController()
  const { signal } = controller
  status.value = 'loading'
  progress.value = ''
  const timeout = setTimeout(() => controller.abort(), 18000)
  try {
    if (!/^[\w-]{43}$/.test(props.credential)) throw new CloudError('closed')
    const response = await fetch('/api/wishes?op=visit', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + props.credential },
      signal,
    })
    if (response.status === 404) throw new CloudError('closed')
    if (response.status === 410) throw new CloudError('unsupported')
    if (!response.ok) throw Error()
    const { content, assets }: GiftSnapshot = await response.json()
    clearTimeout(timeout)
    if (availableTemplate(content.art.id)?.version !== content.art.version)
      throw new CloudError('unsupported')
    draft.value = normalizeDraft(content)
    await nextTick()
    const files = assets.filter((asset) => asset.kind === 'stored')
    const client = transfer(props.credential, signal)
    let missing = false
    for (const [i, file] of files.entries()) {
      progress.value = i + 1 + ' / ' + files.length
      try {
        const blob = await client.read(file.key)
        if (!(await app.value?.restore(file.key, blob))) missing = true
      } catch (e) {
        if (signal.aborted) return
        if (e instanceof CloudError && e.message === 'missing')
          throw new CloudError('closed')
        missing = true
      }
    }
    progress.value = ''
    status.value = missing ? 'partial' : ''
  } catch (e) {
    draft.value = undefined
    progress.value = ''
    status.value = e instanceof CloudError ? e.message : 'unavailable'
  } finally {
    clearTimeout(timeout)
  }
}
void load()
</script>
<template>
  <App
    v-if="draft"
    ref="app"
    visitor-only
    :initial-draft="draft"
    :inert="status ? true : undefined"
  />
  <div v-if="status" class="shared-status" role="status">
    <h1>Winter Wishes</h1>
    <p>{{ t('cloud.' + status) }} {{ progress }}</p>
    <button v-if="status === 'unavailable'" @click="load">
      {{ t('cloud.retry') }}
    </button>
    <button v-if="status === 'partial'" @click="status = ''">
      {{ t('cloud.proceed') }}
    </button>
  </div>
</template>
<style scoped>
.shared-status {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  justify-items: center;
  align-content: center;
  text-align: center;
  padding: 24px;
  background: radial-gradient(ellipse at 50% 35%, #4b2732, #120c15 74%);
  color: #ffe1c8;
}
h1 {
  font:
    italic 38px 'Cormorant Garamond',
    serif;
  margin: 0;
}
p {
  max-width: 28em;
  line-height: 1.7;
}
button {
  background: #ffd5b2;
  color: #321d26;
  cursor: pointer;
  font: inherit;
  border: 0;
  border-radius: 20px;
  padding: 10px 20px;
}
</style>
