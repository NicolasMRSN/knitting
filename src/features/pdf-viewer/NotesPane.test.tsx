import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { INK_COLORS, type Clip, type NotesSize, type PatternDocument, type Stroke } from '../../domain/documents'
import { fakeHandle } from './fakePdfEngine'
import { NotesPane } from './NotesPane'
import type { PdfStatus } from './usePatternPdf'
import type { NewClip } from './useClips'
import type { NewStroke } from './useStrokes'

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
  clips?: readonly Clip[]
  activeClipId?: string | null
  clipError?: string | null
  strokes?: readonly Stroke[]
  inkError?: string | null
  /** Ce que « enregistrer une capture » renvoie ; `null` simule un échec de stockage. */
  created?: Clip | null
}

const clip = (id: string, name: string, page = 3): Clip => ({
  id,
  documentId: 'a',
  name,
  page,
  region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
  createdAt: 1,
})
/** Pas de captures : pour les tests qui rendent le panneau eux-mêmes. */
const noClips = { clips: [], error: null, add: vi.fn(), rename: vi.fn(), remove: vi.fn() }
/** Pas de gribouillis : pour les tests qui rendent le panneau eux-mêmes. */
const noInk = { strokes: [], error: null, add: vi.fn(), remove: vi.fn(), undo: vi.fn(), clearPage: vi.fn() }
const torsades = clip('c1', 'Torsades')
const montage = clip('c2', 'Montage', 1)

function setup({
  documents = [chale],
  selected = documents[0],
  status = 'ready',
  error = null,
  page = 2,
  size = 'small',
  clips = [],
  activeClipId = null,
  clipError = null,
  strokes = [],
  inkError = null,
  created = clip('nouvelle', 'Note 1', 2),
}: Options = {}) {
  const handle = fakeHandle(4)
  const clipApi = {
    clips,
    error: clipError,
    add: vi.fn<(clip: NewClip) => Promise<Clip | undefined>>(async () => created ?? undefined),
    rename: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  }
  const inkApi = {
    strokes,
    error: inkError,
    add: vi.fn<(stroke: NewStroke) => Promise<Stroke | undefined>>(async () => undefined),
    remove: vi.fn(async () => undefined),
    undo: vi.fn(async () => undefined),
    clearPage: vi.fn(async () => undefined),
  }
  const callbacks = { onSelect: vi.fn(), onAdd: vi.fn(), onSize: vi.fn(), onSelectClip: vi.fn() }
  const view = render(
    <NotesPane
      documents={documents}
      selected={selected}
      handle={status === 'ready' ? handle : null}
      status={status}
      error={error}
      page={page}
      size={size}
      clips={clipApi}
      ink={inkApi}
      activeClipId={activeClipId}
      {...callbacks}
    />,
  )
  return { handle, clipApi, inkApi, ...callbacks, user: userEvent.setup(), ...view }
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
    setup({ size: 'min', documents: [chale, semaine2], selected: chale })
    expect(screen.queryByRole('img', { name: /^Page/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Châle' })).toBeInTheDocument()
  })

  it("ne montre pas les pastilles de PDF quand il n'y en a qu'un (la place sert aux notes)", () => {
    setup({ documents: [chale] })
    expect(screen.queryByRole('group', { name: 'PDF du patron' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Notes' })).toBeInTheDocument()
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
      <NotesPane documents={[chale]} selected={chale} handle={handle} status="ready" error={null} page={1} size="small" clips={noClips} ink={noInk} activeClipId={null} onSelectClip={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()} onSize={vi.fn()} />,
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
        clips={noClips}
        ink={noInk}
        activeClipId={null}
        onSelectClip={vi.fn()}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onSize={vi.fn()}
      />,
    )
    await waitFor(() => expect(transform()).toEqual({ x: 0, y: 0, scale: 0.6 }))
  })
})

describe('<NotesPane /> — boutons de zoom dans un vrai navigateur', () => {
  // Un navigateur adresse le clic à l'élément qui a « capturé » le pointeur : si la surface capture le
  // pointeur en touchant −/＋, le bouton ne reçoit jamais son clic (le zoom ne marche plus).
  it('ne capture pas le pointeur quand on touche −/＋, mais le fait sur la page', async () => {
    const capture = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: capture, configurable: true })
    try {
      setup()
      await screen.findByRole('img', { name: /^Page 2 sur 4/ })
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Zoomer les notes' }), { pointerId: 1 })
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Dézoomer les notes' }), { pointerId: 1 })
      expect(capture).not.toHaveBeenCalled()
      fireEvent.pointerDown(screen.getByTestId('notes-surface'), { pointerId: 2, clientX: 100, clientY: 100 })
      expect(capture).toHaveBeenCalledWith(2)
    } finally {
      delete (HTMLElement.prototype as { setPointerCapture?: unknown }).setPointerCapture
    }
  })
})

describe('<NotesPane /> — captures de zone', () => {
  it('liste la page et les captures du PDF, la page étant celle affichée', () => {
    setup({ clips: [torsades, montage], page: 2 })
    const notes = screen.getByRole('group', { name: 'Notes' })
    expect(within(notes).getByRole('button', { name: '📄 Page 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(notes).getByRole('button', { name: 'Torsades' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(notes).getByRole('button', { name: 'Montage' })).toBeInTheDocument()
  })

  it('choisit une capture d’un tap', async () => {
    const { user, onSelectClip } = setup({ clips: [torsades] })
    await user.click(screen.getByRole('button', { name: 'Torsades' }))
    expect(onSelectClip).toHaveBeenCalledWith('c1')
  })

  it('montre la capture active à la place de la page', async () => {
    const { handle } = setup({ clips: [torsades], activeClipId: 'c1' })
    expect(await screen.findByRole('img', { name: 'Note : Torsades' })).toBeInTheDocument()
    await waitFor(() => expect(handle.renders.at(-1)).toMatchObject({ page: 3, region: torsades.region }))
    expect(screen.getByRole('button', { name: 'Torsades' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '📄 Page 2' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('revient à la page d’un tap sur la pastille de page', async () => {
    const { user, onSelectClip } = setup({ clips: [torsades], activeClipId: 'c1' })
    await user.click(screen.getByRole('button', { name: '📄 Page 2' }))
    expect(onSelectClip).toHaveBeenCalledWith(null)
  })

  it('ignore une capture qui n’appartient pas au PDF affiché', async () => {
    setup({ clips: [torsades], activeClipId: 'd-autre' })
    expect(await screen.findByRole('img', { name: /^Page 2 sur 4/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '📄 Page 2' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('un second tap sur la capture active ouvre sa fiche : renommer', async () => {
    const { user, clipApi } = setup({ clips: [torsades], activeClipId: 'c1' })
    await user.click(screen.getByRole('button', { name: 'Torsades' }))
    const name = screen.getByRole('textbox', { name: 'Nom' })
    expect(name).toHaveValue('Torsades')
    await user.clear(name)
    await user.type(name, 'Grosses torsades')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(clipApi.rename).toHaveBeenCalledWith('c1', 'Grosses torsades')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('supprime la capture en deux taps et revient à la page', async () => {
    const { user, clipApi, onSelectClip } = setup({ clips: [torsades], activeClipId: 'c1' })
    await user.click(screen.getByRole('button', { name: 'Torsades' }))
    await user.click(screen.getByRole('button', { name: '🗑 Supprimer' }))
    expect(clipApi.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(clipApi.remove).toHaveBeenCalledWith('c1')
    await waitFor(() => expect(onSelectClip).toHaveBeenCalledWith(null))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('capture la zone affichée : nom proposé, enregistrement, puis affichage de la nouvelle capture', async () => {
    const { user, clipApi, onSelectClip } = setup({ clips: [clip('x', 'Note 1')] })
    await user.click(screen.getByRole('button', { name: 'Capturer la zone affichée' }))
    expect(screen.getByRole('dialog', { name: 'Nouvelle note' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveValue('Note 2')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(clipApi.add).toHaveBeenCalledTimes(1))
    const added = clipApi.add.mock.calls[0]?.[0] as NewClip
    expect(added.page).toBe(2)
    expect(added.name).toBe('Note 2')
    expect(added.region.x).toBeCloseTo(0)
    expect(added.region.y).toBeCloseTo(0)
    expect(added.region.w).toBeCloseTo(1)
    expect(added.region.h).toBeCloseTo(1)
    await waitFor(() => expect(onSelectClip).toHaveBeenCalledWith('nouvelle'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('capture depuis une capture : la page est celle de la capture', async () => {
    const { user, clipApi } = setup({ clips: [torsades], activeClipId: 'c1' })
    await user.click(screen.getByRole('button', { name: 'Capturer la zone affichée' }))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(clipApi.add).toHaveBeenCalled())
    const added = clipApi.add.mock.calls[0]?.[0] as NewClip
    expect(added.page).toBe(3)
    // La zone est exprimée par rapport à la page : elle reste à l’intérieur de la capture regardée.
    expect(added.region.x).toBeGreaterThanOrEqual(torsades.region.x - 1e-9)
    expect(added.region.x + added.region.w).toBeLessThanOrEqual(torsades.region.x + torsades.region.w + 1e-9)
  })

  it('n’affiche pas la nouvelle capture quand l’enregistrement échoue', async () => {
    const { user, onSelectClip, clipApi } = setup({ created: null })
    await user.click(screen.getByRole('button', { name: 'Capturer la zone affichée' }))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(clipApi.add).toHaveBeenCalled())
    expect(onSelectClip).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('agrandit d’abord les notes réduites, puis dit qu’il n’y a rien à capturer si la page n’est pas prête', async () => {
    const { user, onSize, clipApi } = setup({ size: 'min' })
    await user.click(screen.getByRole('button', { name: 'Capturer la zone affichée' }))
    expect(onSize).toHaveBeenCalledWith('small')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(clipApi.add).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent("Rien à capturer pour l'instant")
  })

  it('désactive la capture sans PDF ouvert', () => {
    setup({ documents: [], selected: undefined, status: 'idle' })
    expect(screen.getByRole('button', { name: 'Capturer la zone affichée' })).toBeDisabled()
  })

  it('affiche l’erreur de stockage des captures', () => {
    setup({ clipError: "Impossible d'enregistrer cette modification." })
    expect(screen.getByRole('alert')).toHaveTextContent("Impossible d'enregistrer cette modification.")
  })

  // Le suivi se re-rend à chaque tap de rang : la barre ne doit pas se recaler sur la pastille active à chaque fois,
  // sinon elle reviendrait en arrière pendant qu'on la fait défiler pour atteindre une autre capture.
  describe('barre des pastilles', () => {
    const scrollIntoView = vi.fn()
    const pane = (page: number, activeClipId: string | null) => (
      <NotesPane
        documents={[chale]}
        selected={chale}
        handle={fakeHandle(4)}
        status="ready"
        error={null}
        page={page}
        size="small"
        clips={{ ...noClips, clips: [torsades, montage] }}
        ink={noInk}
        activeClipId={activeClipId}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onSize={vi.fn()}
        onSelectClip={vi.fn()}
      />
    )

    it('ne se recale pas quand le panneau est simplement re-rendu', () => {
      Element.prototype.scrollIntoView = scrollIntoView
      scrollIntoView.mockClear()
      const { rerender } = render(pane(2, 'c1'))
      const afterMount = scrollIntoView.mock.calls.length
      rerender(pane(2, 'c1'))
      rerender(pane(3, 'c1'))
      expect(scrollIntoView).toHaveBeenCalledTimes(afterMount)
    })

    it('garde visible la pastille qu’on vient de choisir', () => {
      Element.prototype.scrollIntoView = scrollIntoView
      const { rerender } = render(pane(2, null))
      scrollIntoView.mockClear()
      rerender(pane(2, 'c2'))
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('button', { name: 'Montage' }))
    })
  })
})

const oneStroke = (over: Partial<Stroke> = {}): Stroke => ({
  id: 'trait',
  documentId: 'a',
  page: 2,
  kind: 'pen',
  size: 'medium',
  color: INK_COLORS[1],
  points: [
    { x: 0.1, y: 0.25 },
    { x: 0.5, y: 0.25 },
  ],
  createdAt: 1,
  ...over,
})

const surface = () => screen.getByTestId('notes-surface')

/** Un trait du doigt : appui, déplacement, relâchement (pointeur 1, repère du conteneur = repère de l'écran dans jsdom). */
function swipe(from: [number, number], to: [number, number], pointerId = 1) {
  fireEvent.pointerDown(surface(), { pointerId, clientX: from[0], clientY: from[1] })
  fireEvent.pointerMove(surface(), { pointerId, clientX: to[0], clientY: to[1] })
  fireEvent.pointerUp(surface(), { pointerId, clientX: to[0], clientY: to[1] })
}

describe('<NotesPane /> — dessin', () => {
  async function startDrawing(options: Options = {}) {
    const result = setup(options)
    await waitFor(() => expect(transform().scale).toBe(0.6))
    await result.user.click(screen.getByRole('button', { name: 'Dessiner sur la page' }))
    return result
  }

  it('propose de dessiner, remplace les pastilles par les outils, et agrandit les notes', async () => {
    const { onSize } = await startDrawing()
    expect(screen.getByRole('toolbar', { name: 'Outils de dessin' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Notes' })).not.toBeInTheDocument()
    expect(onSize).toHaveBeenCalledWith('large')
  })

  it('laisse toute la largeur aux outils : plus de capture ni d’ajout de PDF pendant le dessin', async () => {
    await startDrawing()
    expect(screen.queryByRole('button', { name: 'Capturer la zone affichée' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Ajouter un PDF')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dessiner sur la page' })).not.toBeInTheDocument()
  })

  it('ne redemande pas d’agrandir quand les notes le sont déjà', async () => {
    const { onSize } = await startDrawing({ size: 'large' })
    expect(onSize).not.toHaveBeenCalled()
  })

  it('ne propose pas de dessiner sans page affichée', () => {
    setup({ status: 'loading' })
    expect(screen.getByRole('button', { name: 'Dessiner sur la page' })).toBeDisabled()
  })

  it('enregistre le trait du doigt, en fractions de la page (stylo rouge moyen par défaut)', async () => {
    const { inkApi } = await startDrawing()
    swipe([36, 120], [180, 120]) // échelle 0,6 : (0,1 ; 0,25) → (0,5 ; 0,25) sur la page 600×800
    expect(inkApi.add).toHaveBeenCalledOnce()
    const [drawn] = inkApi.add.mock.calls[0] ?? []
    expect(drawn).toMatchObject({ page: 2, kind: 'pen', size: 'medium', color: INK_COLORS[1] })
    expect(drawn?.points[0]?.x).toBeCloseTo(0.1, 3)
    expect(drawn?.points[0]?.y).toBeCloseTo(0.25, 3)
    expect(drawn?.points.at(-1)?.x).toBeCloseTo(0.5, 3)
  })

  it('un simple appui laisse un point', async () => {
    const { inkApi } = await startDrawing()
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 120, clientY: 240 })
    fireEvent.pointerUp(surface(), { pointerId: 1, clientX: 120, clientY: 240 })
    expect(inkApi.add).toHaveBeenCalledOnce()
    expect(inkApi.add.mock.calls[0]?.[0].points).toHaveLength(1)
  })

  it('trace avec l’outil, la couleur et l’épaisseur choisis', async () => {
    const { user, inkApi } = await startDrawing()
    await user.click(screen.getByRole('button', { name: 'Surligneur' }))
    await user.click(screen.getByRole('button', { name: 'Jaune' }))
    await user.click(screen.getByRole('button', { name: /Épaisseur : moyen/ }))
    swipe([60, 120], [300, 120])
    expect(inkApi.add.mock.calls[0]?.[0]).toMatchObject({ kind: 'highlighter', color: INK_COLORS[4], size: 'thick' })
  })

  it('montre le trait pendant qu’on le trace', async () => {
    const { container } = await startDrawing()
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 60, clientY: 120 })
    fireEvent.pointerMove(surface(), { pointerId: 1, clientX: 200, clientY: 200 })
    expect(container.querySelectorAll('.notes-ink path')).toHaveLength(1)
    fireEvent.pointerUp(surface(), { pointerId: 1, clientX: 200, clientY: 200 })
    expect(container.querySelectorAll('.notes-ink path')).toHaveLength(0) // enregistré : c'est la liste qui le montre
  })

  it('ne déplace pas la page quand on dessine, même zoomée', async () => {
    const { user } = await startDrawing()
    await user.click(screen.getByRole('button', { name: 'Zoomer les notes' }))
    const before = transform()
    swipe([200, 200], [100, 100])
    expect(transform()).toEqual(before)
  })

  it('un deuxième doigt abandonne le trait et pince pour zoomer', async () => {
    const { inkApi } = await startDrawing()
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 150, clientY: 200 })
    fireEvent.pointerDown(surface(), { pointerId: 2, clientX: 210, clientY: 200 })
    fireEvent.pointerMove(surface(), { pointerId: 2, clientX: 270, clientY: 200 })
    expect(transform().scale).toBeCloseTo(1.2, 1)
    fireEvent.pointerUp(surface(), { pointerId: 2, clientX: 270, clientY: 200 })
    fireEvent.pointerUp(surface(), { pointerId: 1, clientX: 150, clientY: 200 })
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('un geste interrompu par le système ne laisse aucun trait', async () => {
    const { inkApi } = await startDrawing()
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 60, clientY: 120 })
    fireEvent.pointerMove(surface(), { pointerId: 1, clientX: 200, clientY: 200 })
    fireEvent.pointerCancel(surface(), { pointerId: 1 })
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('affiche les gribouillis de la page, et d’elle seule', async () => {
    const { container } = setup({ strokes: [oneStroke(), oneStroke({ id: 'autre', page: 3 })] })
    await waitFor(() => expect(transform().scale).toBe(0.6))
    expect(container.querySelectorAll('.notes-ink path')).toHaveLength(1)
  })

  it('les montre aussi dans une capture de zone, qui est un morceau de la page', async () => {
    const { container } = setup({
      clips: [clip('c1', 'Torsades', 2)],
      activeClipId: 'c1',
      strokes: [oneStroke()],
    })
    await screen.findByRole('img', { name: 'Note : Torsades' })
    expect(container.querySelectorAll('.notes-ink path')).toHaveLength(1)
  })

  it('gomme : un appui sur un trait l’efface', async () => {
    const { user, inkApi } = await startDrawing({ strokes: [oneStroke()] })
    await user.click(screen.getByRole('button', { name: 'Gomme' }))
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 120, clientY: 125 }) // (0,2 ; 0,26) : sur le trait
    fireEvent.pointerUp(surface(), { pointerId: 1, clientX: 120, clientY: 125 })
    expect(inkApi.remove).toHaveBeenCalledWith('trait')
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('gomme : n’efface pas deux fois le même trait en glissant dessus', async () => {
    const { user, inkApi } = await startDrawing({ strokes: [oneStroke()] })
    await user.click(screen.getByRole('button', { name: 'Gomme' }))
    fireEvent.pointerDown(surface(), { pointerId: 1, clientX: 100, clientY: 120 })
    fireEvent.pointerMove(surface(), { pointerId: 1, clientX: 140, clientY: 121 })
    fireEvent.pointerMove(surface(), { pointerId: 1, clientX: 180, clientY: 120 })
    fireEvent.pointerUp(surface(), { pointerId: 1, clientX: 180, clientY: 120 })
    expect(inkApi.remove).toHaveBeenCalledTimes(1)
  })

  it('gomme : ne touche rien loin des traits', async () => {
    const { user, inkApi } = await startDrawing({ strokes: [oneStroke()] })
    await user.click(screen.getByRole('button', { name: 'Gomme' }))
    swipe([300, 450], [310, 450])
    expect(inkApi.remove).not.toHaveBeenCalled()
  })

  it('annule le dernier trait de la page affichée', async () => {
    const { user, inkApi } = await startDrawing({ strokes: [oneStroke()] })
    await user.click(screen.getByRole('button', { name: 'Annuler le dernier trait' }))
    expect(inkApi.undo).toHaveBeenCalledWith(2)
  })

  it('efface toute la page en deux appuis', async () => {
    const { user, inkApi } = await startDrawing({ strokes: [oneStroke()] })
    await user.click(screen.getByRole('button', { name: 'Tout effacer sur cette page' }))
    expect(inkApi.clearPage).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sûr ? Tout effacer sur cette page' }))
    expect(inkApi.clearPage).toHaveBeenCalledWith(2)
  })

  it('désactive annuler et tout effacer sur une page sans trait', async () => {
    await startDrawing({ strokes: [oneStroke({ page: 3 })] })
    expect(screen.getByRole('button', { name: 'Annuler le dernier trait' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Tout effacer sur cette page' })).toBeDisabled()
  })

  it('termine le dessin : les pastilles reviennent et la page se déplace de nouveau', async () => {
    const { user, inkApi } = await startDrawing()
    await user.click(screen.getByRole('button', { name: 'Terminer le dessin' }))
    expect(screen.queryByRole('toolbar', { name: 'Outils de dessin' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Notes' })).toBeInTheDocument()
    swipe([60, 120], [300, 120])
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('un clic droit de souris ne trace rien', async () => {
    const { inkApi } = await startDrawing()
    fireEvent.pointerDown(surface(), { pointerId: 1, pointerType: 'mouse', button: 2, clientX: 60, clientY: 120 })
    fireEvent.pointerUp(surface(), { pointerId: 1, pointerType: 'mouse', button: 2, clientX: 60, clientY: 120 })
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('la main déplace la page au lieu de dessiner', async () => {
    const { user, inkApi } = await startDrawing()
    await user.click(screen.getByRole('button', { name: 'Déplacer la page' }))
    swipe([60, 120], [300, 120])
    expect(inkApi.add).not.toHaveBeenCalled()
  })

  it('met le focus sur l’outil en cours en entrant, puis le rend au crayon en sortant', async () => {
    const { user } = await startDrawing()
    expect(screen.getByRole('button', { name: 'Stylo' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Terminer le dessin' }))
    expect(screen.getByRole('button', { name: 'Dessiner sur la page' })).toHaveFocus()
  })

  it('Échap termine le dessin', async () => {
    const { user } = await startDrawing()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('toolbar', { name: 'Outils de dessin' })).not.toBeInTheDocument()
  })

  it('annonce le nombre de traits de la page', async () => {
    const { container } = await startDrawing({ strokes: [oneStroke(), oneStroke({ id: 'deux' }), oneStroke({ id: 'ailleurs', page: 3 })] })
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('Dessin : 2 traits sur cette page')
  })

  it('désarme « tout effacer » quand on change de page', async () => {
    const { user, rerender, clipApi, inkApi, handle, onSelect, onAdd, onSize, onSelectClip } = await startDrawing({ strokes: [oneStroke(), oneStroke({ id: 'p3', page: 3 })] })
    await user.click(screen.getByRole('button', { name: 'Tout effacer sur cette page' }))
    expect(screen.getByRole('button', { name: 'Sûr ? Tout effacer sur cette page' })).toBeInTheDocument()
    rerender(
      <NotesPane documents={[chale]} selected={chale} handle={handle} status="ready" error={null} page={3} size="small" clips={clipApi} ink={inkApi} activeClipId={null} onSelect={onSelect} onAdd={onAdd} onSize={onSize} onSelectClip={onSelectClip} />,
    )
    expect(screen.queryByRole('button', { name: 'Sûr ? Tout effacer sur cette page' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tout effacer sur cette page' })).toBeInTheDocument()
  })

  it('montre l’erreur de stockage des gribouillis', () => {
    setup({ inkError: "Impossible d'enregistrer ce trait." })
    expect(screen.getByRole('alert')).toHaveTextContent("Impossible d'enregistrer ce trait.")
  })
})

describe('<NotesPane /> — pleine hauteur (patron écrit)', () => {
  it('prend la place libre : plus de bouton de taille, et le dessin n’agrandit rien', async () => {
    const onSize = vi.fn()
    const user = userEvent.setup()
    const { container } = render(
      <NotesPane documents={[chale]} selected={chale} handle={fakeHandle(4)} status="ready" error={null} page={1} size="small" clips={noClips} ink={noInk} activeClipId={null} onSelectClip={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()} onSize={onSize} fill />,
    )
    expect(container.querySelector('section')).toHaveAttribute('data-fill', 'true')
    expect(screen.queryByRole('button', { name: 'Changer la taille des notes' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dessiner sur la page' }))
    expect(onSize).not.toHaveBeenCalled()
  })
})
