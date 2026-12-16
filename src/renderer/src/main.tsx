import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

window.addEventListener('error', (e) => window.speaky?.session.reportError(String(e.message)))
window.addEventListener('unhandledrejection', (e) => window.speaky?.session.reportError(String((e.reason as Error)?.message ?? e.reason)))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
