import { createApp } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import './style.css'
import { requestPersistence } from './lib/storage'

registerSW({ immediate: true })
requestPersistence().catch(() => {})
createApp(App).mount('#app')
