import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { requestPersistentStorage } from './data/storage'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root introuvable')

void requestPersistentStorage()

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
