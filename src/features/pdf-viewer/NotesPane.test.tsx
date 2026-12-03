import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { NotesSize, PatternDocument } from '../../domain/documents'
import { fakeHandle } from './fakePdfEngine'
import { NotesPane } from './NotesPane'
import type { PdfStatus } from './usePatternPdf'

const doc = (id: string, name: string, pageCount = 4): PatternDocument => ({ id, projectId: 'p1', name, pageCount, addedAt: 1 })
const chale = doc('a', 'Châle')
const semaine2 = doc('b', 'Semaine 2')

interface Options {
  documents?: readonly PatternDocument[]
  selected?: PatternDocument | undefined
  status?: PdfStatus
  error?: string | null
  page?: number
  size?: NotesSize
}

function setup({ documents = [chale], selected = documents[0], status = 'ready', error = null, page = 2, size = 'small' }: Options = {}) {
  const handle = fakeHandle(4)
  const callbacks = { onSelect: vi.fn(), onAdd: vi.fn(), onSize: vi.fn() }
  const view = render(
    <NotesPane
      documents={documents}
      selected={selected}
      handle={status === 'ready' ? handle : null}
      status={status}
      error={error}
      page={page}
      size={size}
      {...callbacks}
    />,
  )
  return { handle, ...callbacks, user: userEvent.setup(), ...view }
}

const content = () => screen.getByRole('img', { name: /^Page \d sur \d/ })

/** Lit `translate(x px, y px) scale(s)` appliqué à la page. */
function transform() {
  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(content().style.transform)
  if (!match) throw new Error(`transform inattendu : ${content().style.transform}`)
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) }
}

describe('<NotesPane /> — documents', () => {
  it("invite à ajouter le PDF du patron quand il n'y en a pas, et passe le fichier choisi", async () => {
    const { user, onAdd } = setup({ documents: [], selected: undefined, status: 'idle' })
    expect(screen.getByText(/Ajoutez le PDF de votre patron/)).toBeInTheDocument()
    const file = new File(['x'], 'chale.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('Ajouter un PDF'), file)
    expect(onAdd).toHaveBeenCalledWith(file)
  })

  it("liste les PDF du projet et change d'un tap (tricot mystère)", async () => {
    const { user, onSelect } = setup({ documents: [chale, semaine2], selected: semaine2 })
    expect(screen.getByRole('button', { name: 'Semaine 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Châle' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'Châle' }))
    expect(onSelect).toHaveBeenCalledWith('a')
  })

  it('annonce le chargement et les erreurs', () => {
    const loading = setup({ status: 'loading' })
    expect(screen.getByRole('status')).toHaveTextContent(/Chargement/)
    loading.unmount()
    setup({ status: 'error', error: "Impossible d'ouvrir ce PDF." })
    expect(screen.getByRole('alert')).toHaveTextContent("Impossible d'ouvrir ce PDF.")
  })

  it("montre l'erreur d'ajout même quand un PDF est déjà affiché", async () => {
    setup({ error: "Ce fichier n'est pas un PDF lisible." })
    expect(screen.getByRole('alert')).toHaveTextContent(/pas un PDF lisible/)
    expect(await screen.findByRole('img', { name: /^Page \d sur \d/ })).toBeInTheDocument()
  })
})

describe('<NotesPane /> — taille', () => {
  it('propose de changer la taille et la donne au conteneur', async () => {
    const { user, onSize, container } = setup({ size: 'large' })
    expect(container.querySelector('section')).toHaveAttribute('data-size', 'large')
    await user.click(screen.getByRole('button', { name: 'Changer la taille des notes' }))
    expect(onSize).toHaveBeenCalledWith('min')
  })

  it('réduit : plus de page affichée, mais les documents restent accessibles', () => {
    setup({ size: 'min' })
    expect(screen.queryByRole('img', { name: /^Page/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Châle' })).toBeInTheDocument()
  })
})

describe('<NotesPane /> — page zoomable', () => {
  it('dessine la page demandée, nette pour la densité de l’écran', async () => {
    const { handle } = setup({ page: 3 })
    expect(await screen.findByRole('img', { name: 'Page 3 sur 4 de Châle' })).toBeInTheDocument()
    await waitFor(() => expect(handle.renders.length).toBeGreaterThan(0))
    expect(handle.renders.at(-1)).toMatchObject({ page: 3 })
    expect(handle.renders.at(-1)?.scale).toBeGreaterThanOrEqual(1)
  })

  it("démarre avec le texte à la largeur du conteneur, en haut de la page", async () => {
    setup()
    await waitFor(() => expect(transform()).toEqual({ x: 0, y: 0, scale: 0.6 }))
  })

  it('zoome et dézoome aux boutons (jamais un geste seul)', async () => {
    const { user } = setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    await user.click(screen.getByRole('button', { name: 'Zoomer les notes' }))
    expect(transform().scale).toBeCloseTo(0.75, 2)
    await user.click(screen.getByRole('button', { name: 'Dézoomer les notes' }))
    await user.click(screen.getByRole('button', { name: 'Dézoomer les notes' }))
    expect(transform().scale).toBeCloseTo(0.48, 2)
  })

  it('se déplace au doigt une fois zoomée, sans sortir de la page', async () => {
    const { user } = setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    await user.click(screen.getByRole('button', { name: 'Zoomer les notes' }))
    const before = transform()
    const surface = screen.getByTestId('notes-surface')
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 200, clientY: 300 })
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 190, clientY: 290 })
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 190, clientY: 290 })
    const after = transform()
    expect(after.scale).toBe(before.scale)
    expect(after.y).toBeCloseTo(before.y - 10, 1)
    expect(after.x).toBeGreaterThanOrEqual(-90) // largeur 450 dans 360 : au plus 90 px de marge
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 0, clientY: -5000 })
    expect(transform().y).toBeCloseTo(after.y, 1) // le doigt est levé : plus rien ne bouge
  })

  it('ne sort jamais de la page en glissant trop loin', async () => {
    const { user } = setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    await user.click(screen.getByRole('button', { name: 'Zoomer les notes' }))
    const surface = screen.getByTestId('notes-surface')
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 200, clientY: 300 })
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: -4000, clientY: -4000 })
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: -4000, clientY: -4000 })
    expect(transform()).toMatchObject({ x: -90, y: -80 }) // bord bas-droit de la page
  })

  it('zoome au pincement de deux doigts', async () => {
    setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    const surface = screen.getByTestId('notes-surface')
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 150, clientY: 200 })
    fireEvent.pointerDown(surface, { pointerId: 2, clientX: 210, clientY: 200 })
    fireEvent.pointerMove(surface, { pointerId: 2, clientX: 270, clientY: 200 })
    expect(transform().scale).toBeCloseTo(1.2, 1)
    fireEvent.pointerUp(surface, { pointerId: 2, clientX: 270, clientY: 200 })
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 150, clientY: 200 })
  })

  it('zoome à Ctrl + molette et défile à la molette', async () => {
    setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    const surface = screen.getByTestId('notes-surface')
    fireEvent.wheel(surface, { ctrlKey: true, deltaY: -100, clientX: 100, clientY: 100 })
    const zoomed = transform()
    expect(zoomed.scale).toBeGreaterThan(0.6)
    fireEvent.wheel(surface, { deltaY: 40, deltaX: 0 })
    expect(transform().y).toBeLessThan(zoomed.y)
  })

  it("signale une page que le moteur n'arrive pas à dessiner, sans bloquer le reste", async () => {
    const handle = fakeHandle(4)
    handle.render = () => ({ done: Promise.reject(new Error('page corrompue')), cancel: vi.fn() })
    render(
      <NotesPane documents={[chale]} selected={chale} handle={handle} status="ready" error={null} page={1} size="small" onSelect={vi.fn()} onAdd={vi.fn()} onSize={vi.fn()} />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent("Impossible d'afficher cette page.")
    expect(screen.getByRole('button', { name: 'Zoomer les notes' })).toBeEnabled()
  })

  it('revient à la largeur de page en changeant de page', async () => {
    const { user, rerender, handle } = setup()
    await waitFor(() => expect(transform().scale).toBe(0.6))
    await user.click(screen.getByRole('button', { name: 'Zoomer les notes' }))
    rerender(
      <NotesPane
        documents={[chale]}
        selected={chale}
        handle={handle}
        status="ready"
        error={null}
        page={3}
        size="small"
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onSize={vi.fn()}
      />,
    )
    await waitFor(() => expect(transform()).toEqual({ x: 0, y: 0, scale: 0.6 }))
  })
})
