import { createRoot } from 'react-dom/client'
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
