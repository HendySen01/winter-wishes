import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import { heartOfLight } from './art/templates'
import { defaultDraft, selectTemplate } from './draft/model'
import './style.css'

const params = new URLSearchParams(location.search)
const initialDraft =
  params.get('template') === heartOfLight.id
    ? selectTemplate(defaultDraft(), heartOfLight.id, 'defaults')
    : undefined
if (initialDraft) initialDraft.art.composition = heartOfLight.defaultComposition
const visitorOnly = params.get('view') === 'gift'
createApp(App, { visitorOnly, initialDraft }).use(i18n).mount('#app')
