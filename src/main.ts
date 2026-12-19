import { createApp } from 'vue'
import SharedGift from './SharedGift.vue'
import App from './App.vue'
import CreatorWorkspace from './CreatorWorkspace.vue'
import { i18n } from './i18n'
import { availableTemplate } from './art/templates'
import { defaultDraft, selectTemplate } from './draft/model'
import './style.css'

const params = new URLSearchParams(location.search)
const template = availableTemplate(params.get('template'))
const initialDraft = template
  ? selectTemplate(defaultDraft(), template.id, 'defaults')
  : defaultDraft()
if (initialDraft && template)
  initialDraft.art.composition = template.defaultComposition
if (params.get('magic') === 'demo')
  Object.assign(initialDraft.show.magic, {
    gift: true,
    trail: true,
    ornaments: true,
  })
const visitorOnly = params.get('view') === 'gift'
const shared = location.hash.startsWith('#gift=') || params.has('shared')
const credential = location.hash.startsWith('#gift=')
  ? location.hash.slice(6)
  : ''
if (shared) history.replaceState(null, '', '/?shared')
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#gift=')) location.reload()
})
const app = shared
  ? createApp(SharedGift, { credential })
  : visitorOnly
    ? createApp(App, { visitorOnly, initialDraft })
    : createApp(CreatorWorkspace, { initialDraft })
app.use(i18n).mount('#app')
