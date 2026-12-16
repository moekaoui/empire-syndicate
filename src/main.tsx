import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import './ui/styles.css'
import './ui/estate.css'

const OnlineMode = lazy(() => import('./online/OnlineMode'))
const online = new URLSearchParams(window.location.search).get('mode') === 'online'

const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing')
createRoot(root).render(<StrictMode>{online ? <Suspense fallback={<main>Loading online mode…</main>}>
  <OnlineMode />
</Suspense> : <App />}</StrictMode>)
