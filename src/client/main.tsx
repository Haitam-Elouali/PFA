import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/inter'
import 'leaflet/dist/leaflet.css'
import { App } from './shell'
import './style.css'

createRoot(document.getElementById('root')!).render(<App />)
