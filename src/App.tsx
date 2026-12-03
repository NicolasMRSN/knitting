import { useState } from 'react'
import { createDefaultRepository } from './data/defaultRepository'
import { Tracker } from './features/tracker/Tracker'
import { PwaStatus } from './pwa/PwaStatus'
import { useServiceWorker } from './pwa/useServiceWorker'

export function App() {
  const [repository] = useState(createDefaultRepository)
  const serviceWorker = useServiceWorker()
  return (
    <main>
      <Tracker repository={repository} />
      <PwaStatus {...serviceWorker} />
    </main>
  )
}
