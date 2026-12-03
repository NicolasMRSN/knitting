import { useState } from 'react'
import { createDefaultDocumentRepository, createDefaultRepository } from './data/defaultRepository'
import { pdfjsEngine } from './features/pdf-viewer/pdfjsEngine'
import { Tracker } from './features/tracker/Tracker'
import { PwaStatus } from './pwa/PwaStatus'
import { useServiceWorker } from './pwa/useServiceWorker'

export function App() {
  const [repository] = useState(createDefaultRepository)
  const [documentRepository] = useState(createDefaultDocumentRepository)
  const serviceWorker = useServiceWorker()
  return (
    <main>
      <Tracker repository={repository} documentRepository={documentRepository} pdfEngine={pdfjsEngine} />
      <PwaStatus {...serviceWorker} />
    </main>
  )
}
