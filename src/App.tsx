import { useState } from 'react'
import { createDefaultRepository } from './data/defaultRepository'
import { Tracker } from './features/tracker/Tracker'

export function App() {
  const [repository] = useState(createDefaultRepository)
  return (
    <main>
      <Tracker repository={repository} />
    </main>
  )
}
