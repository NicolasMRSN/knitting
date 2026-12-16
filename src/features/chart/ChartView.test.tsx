import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChartView } from './ChartView'
import { DEMO_CHART, DEMO_MARKERS } from './demoChart'

// Conteneur simulé 360 × 520 (src/test-setup.ts) → « tout voir » = 0,3 ; zoom de travail = 1.
// Au départ (rang 1, colonne 1) la vue est calée en bas à DROITE (le tricot se lit de droite à gauche) :
// translate(-840px, -728px) scale(1).
const START = 'translate(-840.00px, -728.00px) scale(1.0000)'

const baseProps = {
  chart: DEMO_CHART,
  markers: DEMO_MARKERS,
  row: 1,
  stitch: 1,
  mode: 'band' as const,
}

function setup(props: Partial<Parameters<typeof ChartView>[0]> = {}) {
  const onSelectColumn = vi.fn()
  const utils = render(<ChartView {...baseProps} onSelectColumn={onSelectColumn} {...props} />)
  const viewport = utils.container.querySelector('.chart-viewport') as HTMLElement
  const content = utils.container.querySelector('.chart-content') as HTMLElement
  return { ...utils, viewport, content, onSelectColumn }
}

const down = (el: Element, id: number, x: number, y: number) => fireEvent.pointerDown(el, { pointerId: id, clientX: x, clientY: y })
const move = (el: Element, id: number, x: number, y: number) => fireEvent.pointerMove(el, { pointerId: id, clientX: x, clientY: y })
const up = (el: Element, id: number, x: number, y: number) => fireEvent.pointerUp(el, { pointerId: id, clientX: x, clientY: y })

describe('<ChartView />', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('colonne masquée : ni trait, ni poignée, et toucher la grille ne la déplace pas', () => {
    const { container, viewport, onSelectColumn } = setup({ columnHidden: true })
    expect(screen.queryByRole('slider', { name: 'Colonne en cours' })).not.toBeInTheDocument()
    expect(container.querySelector('.col-line')).not.toBeInTheDocument()
    expect(container.querySelector('.here-cell')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /40 colonnes et 48 rangs\. Rang 1\.$/ })).toBeInTheDocument()
    down(viewport, 1, 100, 100)
    up(viewport, 1, 100, 100)
    act(() => vi.advanceTimersByTime(1000))
    expect(onSelectColumn).not.toHaveBeenCalled()
  })

  it("décrit la grille et la position aux lecteurs d'écran", () => {
    setup()
    expect(screen.getByRole('img', { name: /40 colonnes et 48 rangs\. Rang 1, maille 1/ })).toBeInTheDocument()
    const slider = screen.getByRole('slider', { name: 'Colonne en cours' })
    expect(slider).toHaveAttribute('aria-valuenow', '1')
    expect(slider).toHaveAttribute('aria-valuetext', 'maille 1 sur 40')
  })

  it('démarre au zoom de travail, calé sur le rang en cours', () => {
    const { content } = setup()
    expect(content.style.transform).toBe(START)
  })

  it('lit la grille de droite à gauche : la colonne 1 est la case de droite', () => {
    const { container, rerender, onSelectColumn } = setup()
    const hereX = () => container.querySelector('.here-cell')?.getAttribute('x')
    expect(hereX()).toBe('1170') // (40 - 1) × 30
    rerender(<ChartView {...baseProps} stitch={40} onSelectColumn={onSelectColumn} />)
    expect(hereX()).toBe('0')
  })

  it('zoome avec les boutons (jamais un geste seul)', () => {
    const { content } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }))
    expect(content.style.transform).toContain('scale(1.2500)')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom arrière' }))
    expect(content.style.transform).toContain('scale(1.0000)')
  })

  it('« tout voir » ⇄ zoom de travail avec le bouton ⤢', () => {
    const { content } = setup()
    const fit = screen.getByRole('button', { name: /Tout voir ou zoom de travail/ })
    fireEvent.click(fit)
    expect(content.style.transform).toContain('scale(0.3000)')
    expect(fit).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Tout voir')).toBeInTheDocument()
    fireEvent.click(fit)
    expect(content.style.transform).toContain('scale(1.0000)')
    expect(fit).toHaveAttribute('aria-pressed', 'false')
  })

  it('affiche le zoom en pourcentage après un zoom', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }))
    expect(screen.getByText('125 %')).toBeInTheDocument()
  })

  it("déplace l'image au doigt, sans marquer de colonne", () => {
    const { viewport, content, onSelectColumn } = setup()
    down(viewport, 1, 100, 100)
    move(viewport, 1, 140, 100)
    up(viewport, 1, 140, 100)
    act(() => vi.advanceTimersByTime(400))
    expect(content.style.transform).toContain('translate(-800.00px, -728.00px)')
    expect(onSelectColumn).not.toHaveBeenCalled()
  })

  it('ignore un tremblement de moins de 6 px', () => {
    const { viewport, content } = setup()
    down(viewport, 1, 100, 100)
    move(viewport, 1, 103, 102)
    expect(content.style.transform).toBe(START)
  })

  it('zoome au pincement autour du point entre les doigts', () => {
    const { viewport, content } = setup()
    down(viewport, 1, 100, 260)
    down(viewport, 2, 260, 260)
    move(viewport, 2, 420, 260)
    expect(content.style.transform).toContain('scale(2.0000)')
  })

  it('un seul doigt restant après un pincement reprend le déplacement', () => {
    const { viewport, content, onSelectColumn } = setup()
    down(viewport, 1, 100, 260)
    down(viewport, 2, 260, 260)
    move(viewport, 2, 420, 260)
    up(viewport, 2, 420, 260)
    move(viewport, 1, 90, 260)
    up(viewport, 1, 90, 260)
    act(() => vi.advanceTimersByTime(400))
    expect(content.style.transform).toContain('scale(2.0000)')
    expect(onSelectColumn).not.toHaveBeenCalled()
  })

  it('un tap marque la colonne touchée après un court délai', () => {
    const { viewport, onSelectColumn } = setup()
    down(viewport, 1, 95, 100)
    up(viewport, 1, 95, 100)
    expect(onSelectColumn).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(300))
    // x = 95 + 840 = 935 → 32e case depuis la gauche → colonne 40 - 31 = 9
    // Le trait se pose là où l'on a touché, dans la case.
    expect(onSelectColumn).toHaveBeenCalledExactlyOnceWith(9, expect.any(Number))
  })

  describe("mode édition des marqueurs (onTapCell)", () => {
    it('un tap renvoie la case touchée tout de suite, sans marquer la colonne', () => {
      const onTapCell = vi.fn()
      const { viewport, onSelectColumn } = setup({ onTapCell })
      down(viewport, 1, 95, 100)
      up(viewport, 1, 95, 100)
      // x = 95 + 840 → colonne 40 - 31 = 9 ; y = 100 + 728 = 828 → rang 48 - 31 = 17
      expect(onTapCell).toHaveBeenCalledExactlyOnceWith({ row: 17, stitch: 9 })
      act(() => vi.advanceTimersByTime(400))
      expect(onSelectColumn).not.toHaveBeenCalled()
    })

    it('deux taps rapprochés comptent pour deux cases (pas de double-tap de zoom)', () => {
      const onTapCell = vi.fn()
      const { viewport, content } = setup({ onTapCell })
      for (let i = 0; i < 2; i++) {
        down(viewport, 1, 95, 100)
        up(viewport, 1, 95, 100)
        act(() => vi.advanceTimersByTime(100))
      }
      expect(onTapCell).toHaveBeenCalledTimes(2)
      expect(content.style.transform).toContain('scale(1.0000)')
    })

    it("ignore un tap en dehors de l'image", () => {
      const onTapCell = vi.fn()
      const { viewport } = setup({ onTapCell })
      fireEvent.click(screen.getByRole('button', { name: /Tout voir ou zoom de travail/ })) // l'image ne remplit plus le conteneur
      act(() => vi.advanceTimersByTime(600))
      down(viewport, 1, 355, 5)
      up(viewport, 1, 355, 5)
      expect(onTapCell).not.toHaveBeenCalled()
    })

    it("entoure la case d'exemple", () => {
      const { container } = setup({ onTapCell: vi.fn(), sample: { row: 1, stitch: 1 } })
      const sample = container.querySelector('.sample-cell')
      expect(sample).toHaveAttribute('x', '1170')
      expect(sample).toHaveAttribute('y', '1222') // (48 - 1) × 26
    })

    it("n'entoure rien sans exemple", () => {
      const { container } = setup({ onTapCell: vi.fn() })
      expect(container.querySelector('.sample-cell')).toBeNull()
    })
  })

  it('un double-tap bascule « tout voir » sans marquer de colonne', () => {
    const { viewport, content, onSelectColumn } = setup()
    for (let i = 0; i < 2; i++) {
      down(viewport, 1, 95, 100)
      up(viewport, 1, 95, 100)
      act(() => vi.advanceTimersByTime(100))
    }
    act(() => vi.advanceTimersByTime(400))
    expect(content.style.transform).toContain('scale(0.3000)')
    expect(onSelectColumn).not.toHaveBeenCalled()
  })

  it('un tap juste après un pincement est ignoré', () => {
    const { viewport, onSelectColumn } = setup()
    down(viewport, 1, 100, 260)
    down(viewport, 2, 260, 260)
    up(viewport, 2, 260, 260)
    up(viewport, 1, 100, 260)
    act(() => vi.advanceTimersByTime(400))
    expect(onSelectColumn).not.toHaveBeenCalled()
  })

  it("ignore les mouvements d'un doigt inconnu", () => {
    const { viewport, content } = setup()
    move(viewport, 7, 10, 10)
    up(viewport, 7, 10, 10)
    expect(content.style.transform).toBe(START)
  })

  it('Ctrl + molette zoome autour du pointeur', () => {
    const { viewport, content } = setup()
    fireEvent.wheel(viewport, { ctrlKey: true, deltaY: -100 })
    expect(content.style.transform).toContain('scale(2.7183)')
  })

  it('molette seule : déplace verticalement', () => {
    const { viewport, content } = setup()
    fireEvent.wheel(viewport, { deltaY: -100, deltaX: 0 })
    expect(content.style.transform).toContain('translate(-840.00px, -628.00px)')
  })

  describe('poignée de colonne', () => {
    it('suit les flèches du clavier', () => {
      const { onSelectColumn } = setup({ stitch: 5 })
      const slider = screen.getByRole('slider')
      // colonne 1 à droite : flèche gauche = numéro suivant, flèche droite = numéro précédent
      fireEvent.keyDown(slider, { key: 'ArrowLeft' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(6)
      fireEvent.keyDown(slider, { key: 'ArrowRight' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(4)
    })

    it('reste dans la grille aux deux extrémités', () => {
      const first = setup({ stitch: 1 })
      fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' })
      expect(first.onSelectColumn).toHaveBeenLastCalledWith(1)
      first.unmount()
      const last = setup({ stitch: 40 })
      fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' })
      expect(last.onSelectColumn).toHaveBeenLastCalledWith(40)
    })

    // VoiceOver et TalkBack envoient haut/bas pour « augmenter / diminuer » un curseur (WCAG 2.1.1, 4.1.2).
    it('suit le sens ARIA des curseurs : haut augmente le numéro, bas le diminue', () => {
      const { onSelectColumn } = setup({ stitch: 5 })
      const slider = screen.getByRole('slider')
      fireEvent.keyDown(slider, { key: 'ArrowUp' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(6)
      fireEvent.keyDown(slider, { key: 'ArrowDown' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(4)
    })

    it('saute de 10 colonnes avec Page précédente / suivante et rejoint les extrémités avec Début / Fin', () => {
      const { onSelectColumn } = setup({ stitch: 15 })
      const slider = screen.getByRole('slider')
      fireEvent.keyDown(slider, { key: 'PageUp' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(25)
      fireEvent.keyDown(slider, { key: 'PageDown' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(5)
      fireEvent.keyDown(slider, { key: 'Home' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(1)
      fireEvent.keyDown(slider, { key: 'End' })
      expect(onSelectColumn).toHaveBeenLastCalledWith(40)
    })

    it('ignore les autres touches', () => {
      const { onSelectColumn } = setup()
      fireEvent.keyDown(screen.getByRole('slider'), { key: 'a' })
      expect(onSelectColumn).not.toHaveBeenCalled()
    })

    it('choisit la colonne en touchant puis en glissant dans la bande', () => {
      const { onSelectColumn } = setup()
      const slider = screen.getByRole('slider')
      fireEvent.pointerDown(slider, { pointerId: 1, clientX: 95, clientY: 10 })
      expect(onSelectColumn).toHaveBeenLastCalledWith(9, expect.any(Number))
      fireEvent.pointerMove(slider, { pointerId: 1, clientX: 200, clientY: 10 })
      expect(onSelectColumn).toHaveBeenCalledTimes(1) // pas de capture : un survol ne déplace rien
      slider.hasPointerCapture = () => true
      fireEvent.pointerMove(slider, { pointerId: 1, clientX: 200, clientY: 10 })
      expect(onSelectColumn).toHaveBeenLastCalledWith(6, expect.any(Number))
    })
  })

  describe('suivi du rang et de la colonne', () => {
    it('garde le rang visible quand il change', () => {
      const { rerender, onSelectColumn } = setup()
      rerender(<ChartView {...baseProps} row={30} onSelectColumn={onSelectColumn} />)
      expect(screen.getByText('30', { selector: '.row-labels span.cur' })).toBeInTheDocument()
    })

    it('garde la colonne visible quand elle change', () => {
      const { rerender, onSelectColumn, content } = setup()
      rerender(<ChartView {...baseProps} stitch={30} onSelectColumn={onSelectColumn} />)
      expect(content.style.transform).not.toBe(START)
      expect(screen.getByText('30', { selector: '.col-strip span.on' })).toBeInTheDocument()
    })
  })

  describe('animation', () => {
    it('glisse vers la nouvelle vue quand le mouvement est autorisé, puis s\'arrête', () => {
      const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
      const { content } = setup()
      fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }))
      expect(content.style.transform).toContain('scale(1.0000)') // pas encore arrivé
      act(() => vi.advanceTimersByTime(100))
      const midway = content.style.transform
      expect(midway).not.toContain('scale(1.0000)')
      expect(midway).not.toContain('scale(1.2500)')
      act(() => vi.advanceTimersByTime(400))
      expect(content.style.transform).toContain('scale(1.2500)')
      matchMedia.mockRestore()
    })

    it("un doigt posé sur la grille arrête l'animation en cours", () => {
      const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
      const { viewport, content } = setup()
      fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }))
      act(() => vi.advanceTimersByTime(100))
      const frozen = content.style.transform
      down(viewport, 1, 100, 100)
      act(() => vi.advanceTimersByTime(400))
      expect(content.style.transform).toBe(frozen)
      matchMedia.mockRestore()
    })
  })

  describe('calques', () => {
    it('colore les cases des marqueurs et numérote les suites', () => {
      const { container } = setup()
      expect(container.querySelector('rect[fill="#bcdcff"]')).not.toBeNull()
      expect(container.querySelector('.run-count')).not.toBeNull()
    })

    it('laisse voir le symbole sous un marqueur moins opaque (retour QA)', () => {
      const { container } = setup({ markers: DEMO_MARKERS.map((marker) => (marker.id === 'm1' ? { ...marker, opacity: 50 } : marker)) })
      expect(container.querySelector('rect[fill="#bcdcff"]')).toHaveAttribute('fill-opacity', '0.5')
      expect(container.querySelector('rect[fill="#ffc08a"]')).not.toHaveAttribute('fill-opacity')
    })

    it('masque les nombres quand on le demande', () => {
      const { container } = setup({ showRunCounts: false })
      expect(container.querySelector('.run-count')).toBeNull()
    })

    it('dessine les symboles en formes, pas en texte', () => {
      const { container } = setup()
      expect(container.querySelector('circle.sym-fill')).not.toBeNull()
      expect(container.querySelector('circle.sym-stroke')).not.toBeNull()
      expect(container.querySelector('line.sym-stroke')).not.toBeNull()
    })

    it('mode inversé : voile tout sauf le rang, laissé nu', () => {
      const { container } = setup({ mode: 'inverted', colors: { row: '#f2b705', column: '#d9663f', veil: '#3a78c2' } })
      expect(container.querySelector<SVGElement>('.row-dim')?.style.fill).toBe('rgba(58, 120, 194, 0.38)')
      expect(container.querySelector('.row-highlight')).toBeNull()
    })

    it('trace la colonne d’un trait posé librement, de la couleur choisie, sans la teinter', () => {
      const { container } = setup({ offset: 0.25, colors: { row: '#f2b705', column: '#2f5d62', veil: '#7846a0' } })
      const line = container.querySelector<SVGElement>('.col-line')
      // Colonne 1 : de 1170 à 1200 ; au quart.
      expect(line?.getAttribute('x1')).toBe('1177.5')
      expect(line?.style.stroke).toBe('rgb(47, 93, 98)')
      expect(container.querySelector('.col-band')).toBeNull()
    })

    it('surligne le rang à la couleur choisie', () => {
      const { container } = setup({ colors: { row: '#3a78c2', column: '#2f5d62', veil: '#7846a0' } })
      expect(container.querySelector<SVGElement>('.row-highlight')?.style.stroke).toBe('rgb(58, 120, 194)')
    })

    it('mode « aucun » : pas de surlignage du rang, quadrillage conservé', () => {
      const { container } = setup({ mode: 'off' })
      expect(container.querySelector('.row-highlight')).toBeNull()
      expect(container.querySelector('.grid-lines')).not.toBeNull()
    })

    it('renforce les symboles quand les cases sont minuscules', () => {
      const { container } = setup()
      const before = container.querySelector('circle.sym-fill')?.getAttribute('r')
      fireEvent.click(screen.getByRole('button', { name: /Tout voir ou zoom de travail/ }))
      expect(container.querySelector('circle.sym-fill')?.getAttribute('r')).not.toBe(before)
    })

    it('sans marqueur, aucune case colorée', () => {
      const { container } = setup({ markers: [] })
      expect(container.querySelector('rect[fill="#bcdcff"]')).toBeNull()
    })
  })
})
