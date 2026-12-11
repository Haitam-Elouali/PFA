import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/inter'
import 'leaflet/dist/leaflet.css'
import { App } from './shell'
import './style.css'

createRoot(document.getElementById('root')!).render(<App />)

// Progressive web app: the shell is cached so the platform opens like an
// installed application, while API calls always stay live.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      /* the platform works without the offline cache */
    })
  })
}
