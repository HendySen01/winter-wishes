import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import './style.css'

const visitorOnly = new URLSearchParams(location.search).get('view') === 'gift'
createApp(App, { visitorOnly }).use(i18n).mount('#app')
