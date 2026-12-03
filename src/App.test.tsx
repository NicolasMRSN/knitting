import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { ServiceWorkerState } from './pwa/useServiceWorker'

// Le vrai hook passe par un module virtuel du plugin PWA, absent sous Vitest.
const serviceWorker = vi.hoisted(() => ({ current: undefined as unknown as ServiceWorkerState }))
vi.mock('./pwa/useServiceWorker', () => ({ useServiceWorker: () => serviceWorker.current }))

describe('<App />', () => {
  beforeEach(() => {
    serviceWorker.current = { offlineReady: false, needRefresh: false, update: vi.fn(), dismiss: vi.fn() }
  })

  it('monte le suivi avec un projet prêt à tricoter', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
    expect(screen.queryByText(/nouvelle version/)).not.toBeInTheDocument()
  })

  it("propose la mise à jour quand le service worker en a une, sans toucher au suivi", async () => {
    serviceWorker.current = { ...serviceWorker.current, needRefresh: true }
    render(<App />)
    expect(await screen.findByText(/nouvelle version/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /Rang 1/ })).toBeInTheDocument()
  })
})
