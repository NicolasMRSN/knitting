import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MARK_COLORS } from '../../domain/pagegrid'
import css from '../../index.css?raw'
import { GridOverlay } from './GridOverlay'

const grid = { box: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 }, columns: 10, rows: 8 }

/** L'overlay dans une « page » de 1000 × 1000 pixels (jsdom ne fait aucune mise en page). */
function renderInPage(ui: React.ReactElement) {
  const result = render(<div className="notes-page">{ui}</div>)
  const page = result.container.querySelector('.notes-page') as HTMLElement
  page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000, right: 1000, bottom: 1000, x: 0, y: 0, toJSON: () => ({}) })
  return result
}

describe('<GridOverlay />', () => {
  it('trace le cadre et les filets d’une proposition, sans poignée', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="proposal" />)
    expect(container.querySelector('.grid-frame')).toBeInTheDocument()
    expect(container.querySelectorAll('.grid-lines path')).toHaveLength(1)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('colonne masquée : le rang reste surligné, sans trait, poignée ni numéro mis en avant', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={3} numbered onColumn={vi.fn()} columnHidden />)
    expect(container.querySelector('.grid-band')).toBeInTheDocument()
    expect(container.querySelector('.grid-cursor')).not.toBeInTheDocument()
    expect(screen.queryByRole('slider', { name: 'Marqueur de colonne' })).not.toBeInTheDocument()
    expect(container.querySelector('.grid-column-number.current')).not.toBeInTheDocument()
  })

  it('surligne le rang et marque la colonne en suivi, sans les filets', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} />)
    const band = container.querySelector<HTMLElement>('.grid-band')
    // Rang 1 : en bas du cadre (bas = 0,6 ; hauteur d'un rang = 0,05), en pourcentages de la page.
    expect(Number.parseFloat(band?.style.top ?? '')).toBeCloseTo(55)
    expect(Number.parseFloat(band?.style.height ?? '')).toBeCloseTo(5)
    expect(Number.parseFloat(band?.style.left ?? '')).toBeCloseTo(10)
    expect(Number.parseFloat(band?.style.width ?? '')).toBeCloseTo(80)
    // Colonne 1 : à droite du cadre ; le trait est au milieu de la case, sur toute la hauteur du cadre.
    const cursor = container.querySelector<HTMLElement>('.grid-cursor')
    expect(Number.parseFloat(cursor?.style.left ?? '')).toBeCloseTo(86)
    expect(Number.parseFloat(cursor?.style.top ?? '')).toBeCloseTo(20)
    expect(Number.parseFloat(cursor?.style.height ?? '')).toBeCloseTo(40)
    expect(container.querySelector('.grid-lines')).not.toBeInTheDocument()
  })

  describe('marqueurs au choix (retour QA du 12 déc.)', () => {
    const colors = { row: '#3a78c2', column: '#2f5d62', veil: '#7846a0' }
    const track = (props: Partial<React.ComponentProps<typeof GridOverlay>> = {}) =>
      renderInPage(<GridOverlay {...grid} mode="track" row={3} column={2} numbered colors={colors} {...props} />)
    const at = (container: HTMLElement, selector: string) => container.querySelector<HTMLElement>(selector)

    it('pose le trait de colonne où on l’a laissé dans la case, sans teinter la colonne', () => {
      const { container } = track({ offset: 0.25 })
      // Colonne 2 : de 0,74 à 0,82 ; au quart : 0,76.
      expect(Number.parseFloat(at(container, '.grid-cursor')?.style.left ?? '')).toBeCloseTo(76)
      expect(at(container, '.grid-cursor')?.style.background).toBe('rgb(47, 93, 98)')
      expect(at(container, '.grid-column')).not.toBeInTheDocument()
    })

    it('met en surbrillance le numéro de la colonne où se trouve le trait, même dans une grille serrée', () => {
      const { container } = track({ columns: 60, column: 37 })
      const current = container.querySelectorAll('.grid-column-number.current')
      expect(current).toHaveLength(1)
      expect(current[0]).toHaveTextContent('37')
      expect((current[0] as HTMLElement).style.background).toBe('rgb(47, 93, 98)')
    })

    it('surligne le rang à la couleur choisie', () => {
      const { container } = track()
      expect(at(container, '.grid-band')?.style.background).toBe('rgba(58, 120, 194, 0.22)')
      expect(at(container, '.grid-band')?.style.outlineColor).toBe('rgb(58, 120, 194)')
      expect(at(container, '.grid-veil')).not.toBeInTheDocument()
    })

    it('inversé : laisse le rang en cours nu et voile le reste, au-dessus et au-dessous', () => {
      const { container } = track({ rowMode: 'inverted' })
      expect(at(container, '.grid-band')).not.toBeInTheDocument()
      const veils = [...container.querySelectorAll<HTMLElement>('.grid-veil')]
      expect(veils).toHaveLength(2)
      // Rang 3 : de 0,45 à 0,5 ; cadre de 0,2 à 0,6.
      expect(Number.parseFloat(veils[0]?.style.top ?? '')).toBeCloseTo(20)
      expect(Number.parseFloat(veils[0]?.style.height ?? '')).toBeCloseTo(25)
      expect(Number.parseFloat(veils[1]?.style.top ?? '')).toBeCloseTo(50)
      expect(Number.parseFloat(veils[1]?.style.height ?? '')).toBeCloseTo(10)
      expect(veils[0]?.style.background).toBe('rgba(120, 70, 160, 0.38)')
    })

    it('inversé : au rang 1, rien à voiler en dessous', () => {
      const { container } = track({ rowMode: 'inverted', row: 1 })
      expect(container.querySelectorAll('.grid-veil')).toHaveLength(1)
    })

    it('masqué : ni surlignage ni voile, le trait de colonne reste', () => {
      const { container } = track({ rowMode: 'off' })
      expect(at(container, '.grid-band')).not.toBeInTheDocument()
      expect(at(container, '.grid-veil')).not.toBeInTheDocument()
      expect(at(container, '.grid-cursor')).toBeInTheDocument()
    })
  })

  it('pose les marqueurs de rang et de colonne en éléments de la page, pas en tracés du calque SVG : ils ne touchent pas à l’image de la grille', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} />)
    expect(container.querySelector('svg .grid-band')).not.toBeInTheDocument()
    expect(container.querySelector('svg .grid-cursor')).not.toBeInTheDocument()
    expect(container.querySelector('.grid-band')).toBeInTheDocument()
    expect(container.querySelector('.grid-cursor')).toBeInTheDocument()
  })

  it('marque la colonne en suivi même sans qu’on la demande : colonne 1 par défaut', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" />)
    expect(container.querySelector('.grid-cursor')).toBeInTheDocument()
  })

  it('colore les cases marquées, rang 1 en bas et colonne 1 à droite', () => {
    const marks = { '1,1': MARK_COLORS[0], '2,3': MARK_COLORS[1] }
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} marks={marks} />)
    const cells = container.querySelectorAll('.grid-mark')
    expect(cells).toHaveLength(2)
    const first = container.querySelector('[data-cell="1,1"]')
    expect(first?.getAttribute('fill')).toBe(MARK_COLORS[0])
    // Case (rang 1, colonne 1) : coin bas droit du cadre (largeur 0,08 ; hauteur 0,05).
    expect(Number(first?.getAttribute('x'))).toBeCloseTo(0.82)
    expect(Number(first?.getAttribute('y'))).toBeCloseTo(0.55)
    expect(Number(first?.getAttribute('width'))).toBeCloseTo(0.08)
    expect(Number(first?.getAttribute('height'))).toBeCloseTo(0.05)
  })

  it('applique à chaque couleur son opacité, y compris aux cases proposées (retour QA)', () => {
    const [orange, green] = MARK_COLORS
    const { container } = renderInPage(
      <GridOverlay {...grid} mode="track" marks={{ '1,1': orange as string, '2,3': green as string }} proposal={{ cells: ['3,3'], color: orange as string }} markOpacity={{ [orange as string]: 40 }} />,
    )
    const opacityOf = (cell: string) => container.querySelector(`[data-cell="${cell}"]`)?.getAttribute('fill-opacity')
    expect(opacityOf('1,1')).toBe('0.4')
    expect(opacityOf('3,3')).toBe('0.4')
    expect(opacityOf('2,3')).toBeNull()
  })

  describe('les marqueurs ne retirent rien aux cases colorées (retour QA du 11 déc.)', () => {
    const rule = (selector: string): string => new RegExp('(?:^|\\n)' + selector.replace('.', '\\.') + '\\s*\\{([^}]*)\\}').exec(css)?.[1] ?? ''
    const marks = { '1,1': MARK_COLORS[0], '2,3': MARK_COLORS[1] }

    it('couvre la case d’un aplat opaque : une couleur claire reste claire sur une case sombre', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="track" row={1} column={1} marks={marks} />)
      for (const cell of container.querySelectorAll('.grid-mark')) {
        expect(cell.getAttribute('fill-opacity')).toBeNull()
        expect(cell.getAttribute('opacity')).toBeNull()
      }
      expect(rule('.grid-mark')).not.toMatch(/opacity/)
    })

    it('garde le quadrillage autour des cases colorées, en un seul tracé', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="paint" marks={marks} />)
      const outlines = container.querySelectorAll('.grid-mark-lines')
      expect(outlines).toHaveLength(1)
      expect(outlines[0]?.getAttribute('d')?.match(/M/g)).toHaveLength(2)
      expect(css).toMatch(/\.grid-mark-lines[^{]*\{[^}]*vector-effect: non-scaling-stroke/)
    })

    it('entoure le rang et la colonne suivis de traits posés sur le quadrillage, sans rien recouvrir dans les cases', () => {
      expect(rule('.grid-band')).toMatch(/outline:/)
      for (const selector of ['.grid-band', '.grid-cursor', '.grid-veil']) expect(rule(selector)).not.toMatch(/border-(?!radius)|mix-blend-mode|(?<![-a-z])opacity/)
      // Le trait de colonne est fin : il ne recouvre pas la case.
      expect(rule('.grid-cursor')).toMatch(/width: calc\(3px/)
      // Un voile très léger : la couleur d’une case colorée reste reconnaissable dessous.
      const alpha = Number(/background:\s*rgba\([^)]*,\s*([\d.]+)\)/.exec(rule('.grid-band'))?.[1] ?? 1)
      expect(alpha).toBeLessThanOrEqual(0.25)
    })

    it('dessine les gribouillis au-dessus des cases colorées et des marqueurs : leur couleur ne change pas', () => {
      expect(rule('.notes-ink')).toMatch(/z-index: 1\b/)
      expect(css).toMatch(/\.grid-handle, \.grid-column-handle, \.grid-run, \.grid-name \{ z-index: 2; \}/)
      for (const selector of ['.grid-band', '.grid-cursor', '.grid-veil', '.grid-overlay']) expect(rule(selector)).not.toMatch(/z-index/)
    })

    it('ne donne l’épaisseur constante à l’écran qu’aux traits, pas aux centaines de cases', () => {
      expect(css).not.toMatch(/\.grid-overlay svg \*\s*\{/)
    })
  })

  it('numérote les suites de plus de 3 cases quand on le demande, et seulement alors', () => {
    const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`2,${column}`, MARK_COLORS[0]]))
    const shown = renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns />)
    expect(screen.getByText('5').closest('.grid-run')).toHaveClass('grid-run')
    expect(screen.getByText('5').closest('.grid-run')).toHaveStyle({ '--digits': '1' })
    shown.unmount()
    renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns={false} />)
    expect(screen.queryByText('5')).not.toBeInTheDocument()
  })

  it('ne numérote pas une suite de 3 cases ou moins', () => {
    const marks = Object.fromEntries([3, 4, 5].map((column) => [`2,${column}`, MARK_COLORS[0]]))
    renderInPage(<GridOverlay {...grid} mode="track" marks={marks} showRuns />)
    expect(screen.queryByText('3')).not.toBeInTheDocument()
  })

  it('numérote les rangs (1 en bas) et les colonnes (1 à droite) hors de la grille, à la demande', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="track" numbered />)
    const rows = [...container.querySelectorAll('.grid-row-number')].map((node) => node.textContent)
    const columns = [...container.querySelectorAll('.grid-column-number')].map((node) => node.textContent)
    expect(rows).toHaveLength(8)
    expect(columns).toHaveLength(10)
    expect(rows[0]).toBe('8')
    expect(rows[7]).toBe('1')
    expect(columns[0]).toBe('10')
    expect(columns[9]).toBe('1')
  })

  it('espère les numéros quand la grille est serrée', () => {
    const tight = { box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }, columns: 60, rows: 60 }
    const { container } = renderInPage(<GridOverlay {...tight} mode="track" numbered />)
    expect(container.querySelectorAll('.grid-row-number').length).toBeLessThan(60)
    expect(container.querySelectorAll('.grid-column-number').length).toBeLessThan(60)
    expect(container.querySelector('.grid-row-number')?.textContent).toBe('60')
  })

  it('montre une grille non suivie en pointillés, avec son nom', () => {
    const { container } = renderInPage(<GridOverlay {...grid} mode="other" label="Talon" />)
    expect(container.querySelector('.grid-frame')).toBeInTheDocument()
    expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
    expect(screen.getByText('Talon')).toHaveClass('grid-name')
  })

  it('offre quatre poignées en calibrage, une par coin, chacune à son coin du cadre', () => {
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={vi.fn()} />)
    const at = (name: string) => screen.getByRole('button', { name })
    expect(at('Coin haut gauche du cadre')).toHaveStyle({ left: '10%', top: '20%' })
    expect(at('Coin haut droit du cadre')).toHaveStyle({ left: '90%', top: '20%' })
    expect(at('Coin bas gauche du cadre')).toHaveStyle({ left: '10%', top: '60%' })
    expect(at('Coin bas droit du cadre')).toHaveStyle({ left: '90%', top: '60%' })
  })

  it('déplace le coin haut droit ou bas gauche au doigt, en fractions de la page', () => {
    const onCorner = vi.fn()
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
    const topRight = screen.getByRole('button', { name: 'Coin haut droit du cadre' })
    fireEvent.pointerDown(topRight, { pointerId: 1, clientX: 900, clientY: 200 })
    fireEvent.pointerMove(topRight, { pointerId: 1, clientX: 850, clientY: 150 })
    expect(onCorner).toHaveBeenLastCalledWith('topRight', 0.85, 0.15)
    const bottomLeft = screen.getByRole('button', { name: 'Coin bas gauche du cadre' })
    fireEvent.pointerDown(bottomLeft, { pointerId: 2, clientX: 100, clientY: 600 })
    fireEvent.pointerMove(bottomLeft, { pointerId: 2, clientX: 150, clientY: 650 })
    expect(onCorner).toHaveBeenLastCalledWith('bottomLeft', 0.15, 0.65)
  })

  it('déplace les poignées au clavier', async () => {
    const onCorner = vi.fn()
    const user = userEvent.setup()
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
    const topLeft = screen.getByRole('button', { name: 'Coin haut gauche du cadre' })
    expect(screen.getByRole('button', { name: 'Coin bas droit du cadre' })).toBeInTheDocument()
    topLeft.focus()
    await user.keyboard('{ArrowRight}')
    expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1 + 0.005, 0.2)
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1, 0.2 - 0.02)
    await user.keyboard('{ArrowLeft}{ArrowDown}')
    expect(onCorner).toHaveBeenCalledTimes(4)
    await user.keyboard('a')
    expect(onCorner).toHaveBeenCalledTimes(4)
  })

  it('déplace une poignée au doigt, en fractions de la page', () => {
    const onCorner = vi.fn()
    renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
    const bottomRight = screen.getByRole('button', { name: 'Coin bas droit du cadre' })
    fireEvent.pointerDown(bottomRight, { pointerId: 1, clientX: 900, clientY: 600 })
    fireEvent.pointerMove(bottomRight, { pointerId: 1, clientX: 800, clientY: 700 })
    expect(onCorner).toHaveBeenLastCalledWith('bottomRight', 0.8, 0.7)
    fireEvent.pointerUp(bottomRight, { pointerId: 1 })
    fireEvent.pointerMove(bottomRight, { pointerId: 1, clientX: 100, clientY: 100 })
    expect(onCorner).toHaveBeenCalledTimes(1)
  })

  it('ne laisse pas le toucher d’une poignée déplacer la page', () => {
    const onPointerDown = vi.fn()
    render(
      <div onPointerDown={onPointerDown}>
        <div className="notes-page">
          <GridOverlay {...grid} mode="manual" onCorner={vi.fn()} />
        </div>
      </div>,
    )
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Coin haut gauche du cadre' }), { pointerId: 1 })
    expect(onPointerDown).not.toHaveBeenCalled()
  })

describe('lignes déplacées et ligne choisie (calibrage)', () => {
    const moved = { ...grid, columns: 4, rows: 2, columnCuts: [0.2, 0.5, 0.6] }

    it('trace les filets là où les lignes sont, pas à intervalles égaux', () => {
      const { container } = renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} />)
      const path = container.querySelector('.grid-lines path')?.getAttribute('d') ?? ''
      // Cadre 0,1 → 0,9 (largeur 0,8) : lignes à 0,1 + 0,8 × (0 ; 0,2 ; 0,5 ; 0,6 ; 1).
      for (const x of [0.1, 0.26, 0.5, 0.58, 0.9]) expect(path).toContain(`M${x} `)
    })

    it('surligne la ligne choisie et y pose une poignée à 44 px, nommée', () => {
      const { container } = renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="column" line={2} onLine={vi.fn()} />)
      const marker = container.querySelector('.grid-line-selected')
      expect(Number(marker?.getAttribute('x1'))).toBeCloseTo(0.5)
      expect(Number(marker?.getAttribute('y1'))).toBeCloseTo(0.2)
      expect(Number(marker?.getAttribute('y2'))).toBeCloseTo(0.6)
      const handle = screen.getByRole('button', { name: 'Ligne 2 des colonnes' })
      expect(handle).toHaveStyle({ left: '50%', top: '40%' })
    })

    it('côté rangs : la ligne est horizontale, la poignée au milieu', () => {
      const { container } = renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="row" line={1} onLine={vi.fn()} />)
      const marker = container.querySelector('.grid-line-selected')
      expect(Number(marker?.getAttribute('y1'))).toBeCloseTo(0.4)
      expect(Number(marker?.getAttribute('x1'))).toBeCloseTo(0.1)
      expect(Number(marker?.getAttribute('x2'))).toBeCloseTo(0.9)
      expect(screen.getByRole('button', { name: 'Ligne 1 des rangs' })).toHaveStyle({ left: '50%', top: '40%' })
    })

    it('déplace la ligne au doigt et l’aimante au filet du PDF le plus proche', () => {
      const onLine = vi.fn()
      renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="column" line={2} onLine={onLine} lines={{ vertical: [0.42], horizontal: [] }} />)
      const handle = screen.getByRole('button', { name: 'Ligne 2 des colonnes' })
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 500, clientY: 400 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 430, clientY: 400 })
      expect(onLine).toHaveBeenLastCalledWith(0.42)
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 700, clientY: 400 })
      expect(onLine).toHaveBeenLastCalledWith(0.7)
      fireEvent.pointerUp(handle, { pointerId: 1 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 100, clientY: 400 })
      expect(onLine).toHaveBeenCalledTimes(2)
    })

    it('déplace une ligne de rang au doigt dans le sens vertical', () => {
      const onLine = vi.fn()
      renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="row" line={1} onLine={onLine} />)
      const handle = screen.getByRole('button', { name: 'Ligne 1 des rangs' })
      fireEvent.pointerDown(handle, { pointerId: 1 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 500, clientY: 450 })
      expect(onLine).toHaveBeenLastCalledWith(0.45)
    })

    it('se déplace aussi aux flèches, d’un cran ou d’un grand cran avec Maj', async () => {
      const onLine = vi.fn()
      const user = userEvent.setup()
      renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="column" line={2} onLine={onLine} />)
      screen.getByRole('button', { name: 'Ligne 2 des colonnes' }).focus()
      await user.keyboard('{ArrowRight}')
      expect(onLine).toHaveBeenLastCalledWith(0.5 + 0.005)
      await user.keyboard('{Shift>}{ArrowLeft}{/Shift}')
      expect(onLine).toHaveBeenLastCalledWith(0.5 - 0.02)
      await user.keyboard('a')
      expect(onLine).toHaveBeenCalledTimes(2)
    })

    it('sans ligne choisie (ou hors réglage), ni surbrillance ni poignée de ligne', () => {
      const none = renderInPage(<GridOverlay {...moved} mode="manual" onCorner={vi.fn()} lineAxis="column" line={0} onLine={vi.fn()} />)
      expect(none.container.querySelector('.grid-line-selected')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Ligne \d/ })).not.toBeInTheDocument()
    })

    it('suit une grille aux colonnes déplacées : case et colonne marquée', () => {
      const { container } = renderInPage(<GridOverlay {...moved} mode="track" row={1} column={1} marks={{ '1,1': MARK_COLORS[0] }} />)
      // Colonne 1 = la dernière à droite : de 0,58 à 0,9.
      const mark = container.querySelector('[data-cell="1,1"]')
      expect(Number(mark?.getAttribute('x'))).toBeCloseTo(0.58)
      expect(Number(mark?.getAttribute('width'))).toBeCloseTo(0.32)
    })
  })

  describe('marqueur de colonne déplaçable (suivi)', () => {
    const track = (onColumn = vi.fn(), column = 3) => ({ onColumn, ...renderInPage(<GridOverlay {...grid} mode="track" row={1} column={column} onColumn={onColumn} />) })

    it('est une poignée glissable posée sur la colonne suivie, nommée et bornée pour les lecteurs d’écran', () => {
      track()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      expect(handle).toHaveAttribute('aria-valuemin', '1')
      expect(handle).toHaveAttribute('aria-valuemax', '10')
      expect(handle).toHaveAttribute('aria-valuenow', '3')
      expect(handle).toHaveAttribute('aria-valuetext', 'Colonne 3 sur 10')
    })

    it('suit le doigt : le trait se pose où l’on veut, et s’enregistre quand on le lâche', () => {
      const { onColumn, container } = track()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      const line = () => Number.parseFloat(container.querySelector<HTMLElement>('.grid-cursor')?.style.left ?? '')
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 660, clientY: 400 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 400, clientY: 400 })
      // Cadre 0,1–0,9 sur 1000 px, 10 colonnes de 80 px, colonne 1 à droite : x = 400 → colonne 7, aux trois quarts.
      expect(onColumn).toHaveBeenLastCalledWith(7, expect.closeTo(0.75))
      expect(line()).toBeCloseTo(40)
      // Dans la même case, le trait suit le doigt sans écrire à chaque mouvement.
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 360, clientY: 400 })
      expect(line()).toBeCloseTo(36)
      expect(onColumn).toHaveBeenCalledTimes(1)
      fireEvent.pointerUp(handle, { pointerId: 1 })
      expect(onColumn).toHaveBeenLastCalledWith(7, expect.closeTo(0.25))
      expect(onColumn).toHaveBeenCalledTimes(2)
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 800, clientY: 400 })
      expect(onColumn).toHaveBeenCalledTimes(2)
    })

    it('reste au bord de la grille quand le doigt en sort', () => {
      const { onColumn } = track()
      const handle = screen.getByRole('slider', { name: 'Marqueur de colonne' })
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 660, clientY: 400 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 5, clientY: 400 })
      expect(onColumn).toHaveBeenLastCalledWith(10, expect.closeTo(0))
    })

    it('ne laisse pas le toucher de la poignée déplacer la page', () => {
      const parentDown = vi.fn()
      render(
        <div className="notes-page" onPointerDown={parentDown}>
          <GridOverlay {...grid} mode="track" row={1} column={3} onColumn={vi.fn()} />
        </div>,
      )
      fireEvent.pointerDown(screen.getByRole('slider', { name: 'Marqueur de colonne' }), { pointerId: 1, clientX: 660, clientY: 400 })
      expect(parentDown).not.toHaveBeenCalled()
    })

    it('avance et recule aussi au clavier, sans sortir de la grille', async () => {
      const user = userEvent.setup()
      const { onColumn } = track(vi.fn(), 3)
      screen.getByRole('slider', { name: 'Marqueur de colonne' }).focus()
      await user.keyboard('{ArrowLeft}')
      expect(onColumn).toHaveBeenLastCalledWith(4, 0.5)
      await user.keyboard('{ArrowRight}')
      expect(onColumn).toHaveBeenLastCalledWith(2, 0.5)
    })

    it('n’existe pas sans demande (grille vue sans pouvoir la régler)', () => {
      renderInPage(<GridOverlay {...grid} mode="track" row={1} column={3} />)
      expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    })
  })

  describe('coloriage (mode paint)', () => {
    const marks = Object.fromEntries([3, 4, 5, 6, 7].map((column) => [`2,${column}`, MARK_COLORS[0]]))

    it('montre les cases colorées, leurs nombres et les numéros, sans rang surligné ni trait de colonne', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="paint" marks={marks} showRuns numbered />)
      expect(container.querySelectorAll('.grid-mark')).toHaveLength(5)
      expect(container.querySelector('.grid-run')).toHaveTextContent('5')
      expect(container.querySelectorAll('.grid-row-number').length).toBeGreaterThan(0)
      expect(container.querySelector('.grid-band')).not.toBeInTheDocument()
      expect(container.querySelector('.grid-cursor')).not.toBeInTheDocument()
      expect(container.querySelector('.grid-lines')).toBeInTheDocument()
    })

    it('cache les nombres quand on ne les demande pas', () => {
      const { container } = renderInPage(<GridOverlay {...grid} mode="paint" marks={marks} />)
      expect(container.querySelector('.grid-run')).not.toBeInTheDocument()
    })
  })

  describe('coins libres (retour QA du 11 déc. : pas de paliers)', () => {
    const lines = { vertical: [0.3, 0.7], horizontal: [0.25, 0.5] }
    /** La page fait 400 × 300 ; le coin haut gauche est à (0,1 ; 0,2) = (40 px ; 60 px). On le saisit pile dessus, puis on glisse. */
    const drag = (container: HTMLElement, x: number, y: number) => {
      const page = container.querySelector<HTMLElement>('.notes-page') as HTMLElement
      page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const handle = screen.getByRole('button', { name: 'Coin haut gauche du cadre' })
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 40, clientY: 60 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: x, clientY: y })
    }

    it('ne colle pas le coin à un filet voisin, même à quelques pixels : il va exactement où est le doigt', () => {
      const onCorner = vi.fn()
      const { container } = renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={lines} />)
      drag(container, 400 * 0.3 + 10, 300 * 0.25 - 8)
      const [, x, y] = onCorner.mock.lastCall as [string, number, number]
      expect(x).toBeCloseTo(0.325, 5)
      expect(y).toBeCloseTo((300 * 0.25 - 8) / 300, 5)
    })

    it('avance pixel par pixel : un pixel de doigt = un pixel de coin', () => {
      const onCorner = vi.fn()
      const { container } = renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={lines} />)
      const positions: number[] = []
      for (const x of [120, 121, 122, 123]) {
        drag(container, x, 60)
        positions.push((onCorner.mock.lastCall as [string, number, number])[1])
      }
      expect(positions.map((p) => Math.round(p * 400))).toEqual([120, 121, 122, 123])
    })

    it('ne saute pas sous le doigt : saisi au bord de la poignée, le coin garde son écart avec le doigt', () => {
      const onCorner = vi.fn()
      const { container } = renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} />)
      const page = container.querySelector<HTMLElement>('.notes-page') as HTMLElement
      page.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const handle = screen.getByRole('button', { name: 'Coin haut gauche du cadre' })
      // Le doigt touche la poignée 15 px à droite et 10 px sous le coin (40 ; 60) : le coin ne bouge pas tant que le doigt ne bouge pas.
      fireEvent.pointerDown(handle, { pointerId: 1, clientX: 55, clientY: 70 })
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 55, clientY: 70 })
      const [, x0, y0] = onCorner.mock.lastCall as [string, number, number]
      expect(x0 * 400).toBeCloseTo(40, 5)
      expect(y0 * 300).toBeCloseTo(60, 5)
      // Le doigt avance de 100 px : le coin aussi.
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 155, clientY: 70 })
      const [, x1] = onCorner.mock.lastCall as [string, number, number]
      expect(x1 * 400).toBeCloseTo(140, 5)
    })

    it('ne bouge pas le coin d’un simple toucher', () => {
      const onCorner = vi.fn()
      renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={lines} />)
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Coin haut gauche du cadre' }), { pointerId: 1, clientX: 100, clientY: 200 })
      expect(onCorner).not.toHaveBeenCalled()
    })

    it('ne colle pas les coups de flèche : ils servent à régler au pixel près', () => {
      const onCorner = vi.fn()
      renderInPage(<GridOverlay {...grid} mode="manual" onCorner={onCorner} lines={{ vertical: [0.102], horizontal: [0.2] }} />)
      fireEvent.keyDown(screen.getByRole('button', { name: 'Coin haut gauche du cadre' }), { key: 'ArrowRight' })
      expect(onCorner).toHaveBeenLastCalledWith('topLeft', 0.1 + 0.005, 0.2)
    })
  })
})
