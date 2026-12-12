import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import { availableTemplate } from './art/templates'
import { defaultDraft, selectTemplate } from './draft/model'
import './style.css'

const params = new URLSearchParams(location.search)
const template = availableTemplate(params.get('template'))
const initialDraft = template
  ? selectTemplate(defaultDraft(), template.id, 'defaults')
  : undefined
if (initialDraft && template)
  initialDraft.art.composition = template.defaultComposition
const visitorOnly = params.get('view') === 'gift'
createApp(App, { visitorOnly, initialDraft }).use(i18n).mount('#app')
