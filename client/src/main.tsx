import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/im-fell-english/400.css'
import '@fontsource-variable/source-serif-4'
import '@fontsource/courier-prime/400.css'
import '@fontsource/courier-prime/700.css'
import './index.css'
import './motion.css'
import { App } from './app/App'
import { restoreDensity } from './lib/density'
import { followPointer } from './lib/pointer'

followPointer()
restoreDensity()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
