import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { MIDDLE_OFFSET } from '../../domain/counters'
import { DEFAULT_MARKER_STYLE, markerColorsOf, readableOn, tint, type MarkerColors, type RowMarkerMode } from '../../domain/projects'
import {
  columnBand,
  cursorAt,
  cursorX,
  edgesOf,
  linePosition,
  markKey,
  markRuns,
  paintMarks,
  rowBand,
  snapToLines,
  type Axis,
  type Corner,
  type GridMarks,
  type GridProposal,
  type PageLines,
} from '../../domain/pagegrid'

/** Un cran de flèche, et un cran de flèche avec Maj, en fractions de la page. */
const NUDGE = 0.005
const BIG_NUDGE = 0.02
/** Une ligne (pas un coin) lâchée à moins de ça (en pixels d'écran) d'un filet détecté s'y colle. */
const SNAP_PX = 24

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const CORNER_LABEL: Record<Corner, string> = {
  topLeft: 'Coin haut gauche du cadre',
  topRight: 'Coin haut droit du cadre',
  bottomLeft: 'Coin bas gauche du cadre',
  bottomRight: 'Coin bas droit du cadre',
}

interface GridOverlayProps extends GridProposal {
  /** `proposal` : à valider ; `manual` : à régler (poignées) ; `track` : rang surligné et colonne marquée ; `paint` : cases à colorier, sans rang ni colonne ; `other` : une grille qu'on ne suit pas, en pointillés. */
  readonly mode: 'proposal' | 'manual' | 'track' | 'paint' | 'other'
  /** Rang de la grille (1 en bas) et colonne (1 à droite) à marquer, en suivi. */
  readonly row?: number
  readonly column?: number
  /** Place du trait dans sa colonne (0 = bord gauche, 1 = bord droit). */
  readonly offset?: number
  /** En suivi : pas de marqueur de colonne (ni trait, ni poignée, ni numéro mis en avant). */
  readonly columnHidden?: boolean
  /** Marqueur de rang : surligné, inversé (le reste voilé) ou masqué ; et les couleurs choisies. */
  readonly rowMode?: RowMarkerMode
  readonly colors?: MarkerColors
  readonly onCorner?: (corner: Corner, x: number, y: number) => void
  /** Filets trouvés sur la page, en `manual` : la ligne qu'on corrige au doigt s'y colle si elle en est proche. */
  readonly lines?: PageLines
  /** Cases colorées à la main, et si les suites de plus de 3 cases portent leur nombre. */
  readonly marks?: GridMarks | undefined
  readonly showRuns?: boolean
  /** Numéros de rang et de colonne, hors de la grille (à n'activer que si la vue laisse de la marge autour). */
  readonly numbered?: boolean
  /** Nom de la grille, en `other`. */
  readonly label?: string
  /** En suivi : le marqueur de colonne se glisse au doigt (ou aux flèches) ; absent : on ne fait que le voir. */
  readonly onColumn?: (column: number, offset: number) => void
  /** En `manual` : la ligne qu'on règle (côté et numéro de 1 à N − 1 ; 0 : aucune) et où la poser (fraction de la page). */
  readonly lineAxis?: Axis
  readonly line?: number
  readonly onLine?: (value: number) => void
  /** Cases (« rang,colonne ») proposées par la reconnaissance des cases semblables, montrées dans la couleur choisie en attendant d'être validées. */
  readonly proposal?: CellProposal | undefined
  /** Opacité des cases de chaque couleur, en pourcentage ; couleur absente : opaque. */
  readonly markOpacity?: Readonly<Record<string, number>> | undefined
}

export interface CellProposal {
  readonly cells: readonly string[]
  readonly color: string
}

const pct = (fraction: number): string => `${fraction * 100}%`

const DEFAULT_COLORS = markerColorsOf(DEFAULT_MARKER_STYLE, 1)
const BAND_ALPHA = 0.22
const VEIL_ALPHA = 0.38
/** Sous cette hauteur (fraction de la page), un voile n'est qu'un arrondi : rien à dessiner. */
const EPSILON = 1e-6

/** Au plus ~20 numéros par côté : au-delà, un sur deux, trois… (le 1 reste toujours). */
const MAX_LABELS = 20
const labelStep = (count: number): number => Math.ceil(count / MAX_LABELS)
const labelled = (n: number, count: number): boolean => n === 1 || n % labelStep(count) === 0

/**
 * Un coin du cadre se déplace librement, au pixel près (retour QA du 11 déc.) : ni palier ni aimantation, pour le poser pile
 * sur le coin de la grille. On garde l'écart entre le doigt et le coin au moment de la saisie : saisi au bord de la poignée,
 * le coin ne saute pas sous le doigt, qui ne le cache plus.
 */
function Handle({ corner, x, y, onCorner }: { corner: Corner; x: number; y: number; onCorner: (corner: Corner, x: number, y: number) => void }) {
  const dragging = useRef<{ readonly pointerId: number; readonly dx: number; readonly dy: number } | null>(null)
  const pageRect = (target: HTMLElement) => target.closest('.notes-page')?.getBoundingClientRect()

  const handleDown = (event: PointerEvent<HTMLButtonElement>) => {
    // Le toucher d'une poignée ne doit ni déplacer la page ni tracer : il n'arrive pas à la surface.
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const rect = pageRect(event.currentTarget)
    dragging.current = {
      pointerId: event.pointerId,
      dx: rect ? (event.clientX - rect.left) / rect.width - x : 0,
      dy: rect ? (event.clientY - rect.top) / rect.height - y : 0,
    }
  }

  const handleMove = (event: PointerEvent<HTMLButtonElement>) => {
    const grab = dragging.current
    if (grab?.pointerId !== event.pointerId) return
    const rect = pageRect(event.currentTarget)
    if (!rect) return
    onCorner(corner, (event.clientX - rect.left) / rect.width - grab.dx, (event.clientY - rect.top) / rect.height - grab.dy)
  }

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    const step = event.shiftKey ? BIG_NUDGE : NUDGE
    onCorner(corner, x + direction[0] * step, y + direction[1] * step)
  }

  return (
    <button
      type="button"
      className="grid-handle"
      aria-label={CORNER_LABEL[corner]}
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
      onKeyDown={handleKey}
    />
  )
}

/**
 * La poignée de la ligne choisie : 44 px à l'écran, posée au milieu de la ligne, qu'elle déplace dans son sens (en x pour une colonne,
 * en y pour un rang). Elle s'aimante aux filets trouvés dans le PDF, comme les coins, et se règle aussi aux flèches.
 */
function LineHandle({ grid, axis, line, onLine, lines }: { grid: GridProposal; axis: Axis; line: number; onLine: (value: number) => void; lines?: PageLines | undefined }) {
  const dragging = useRef<number | null>(null)
  const { box } = grid
  const position = linePosition(grid, axis, line)
  const x = axis === 'column' ? position : (box.left + box.right) / 2
  const y = axis === 'column' ? (box.top + box.bottom) / 2 : position
  const name = `Ligne ${line} des ${axis === 'column' ? 'colonnes' : 'rangs'}`

  const handleDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragging.current = event.pointerId
  }

  const handleMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragging.current !== event.pointerId) return
    const rect = event.currentTarget.closest('.notes-page')?.getBoundingClientRect()
    if (!rect) return
    const size = axis === 'column' ? rect.width : rect.height
    const value = axis === 'column' ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height
    onLine(snapToLines(value, (axis === 'column' ? lines?.vertical : lines?.horizontal) ?? [], SNAP_PX / size))
  }

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    const step = (event.shiftKey ? BIG_NUDGE : NUDGE) * (axis === 'column' ? direction[0] : direction[1])
    onLine(position + step)
  }

  return (
    <button
      type="button"
      className="grid-handle grid-line-handle"
      aria-label={name}
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
      onKeyDown={handleKey}
    />
  )
}

interface Cursor {
  readonly column: number
  readonly offset: number
}

/**
 * Le trait de colonne, posé librement dans la case, et la poignée qu'on attrape : une bande tactile de 44 px (à l'écran)
 * centrée sur le trait, avec sa pastille ronde en bas. Le trait suit le doigt ; on enregistre en changeant de colonne puis
 * en le lâchant, pas à chaque mouvement. ← et → le décalent d'une colonne. La poignée ne touche pas la page.
 */
function ColumnCursor({ grid, column, offset, color, onColumn }: { grid: GridProposal; color: string; onColumn?: ((column: number, offset: number) => void) | undefined } & Cursor) {
  // Pendant le glissé : la place sous le doigt, et ce qui en a déjà été enregistré.
  const drag = useRef<{ readonly pointerId: number; place: Cursor | null; sent: Cursor | null } | null>(null)
  const [dragged, setDragged] = useState<Cursor | null>(null)
  const shown = dragged ?? { column, offset }
  const { box, columns } = grid
  const style = { left: pct(cursorX(grid, shown.column, shown.offset)), top: pct(box.top), height: pct(box.bottom - box.top) }

  const handleDown = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { pointerId: event.pointerId, place: null, sent: null }
  }

  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    const grab = drag.current
    if (!onColumn || grab?.pointerId !== event.pointerId) return
    const rect = event.currentTarget.closest('.notes-page')?.getBoundingClientRect()
    if (!rect) return
    const next = cursorAt(grid, (event.clientX - rect.left) / rect.width)
    if (next.column !== (grab.sent?.column ?? column)) {
      grab.sent = next
      onColumn(next.column, next.offset)
    }
    grab.place = next
    setDragged(next)
  }

  const handleUp = () => {
    const grab = drag.current
    drag.current = null
    setDragged(null)
    if (grab?.place && grab.place !== grab.sent) onColumn?.(grab.place.column, grab.place.offset)
  }

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    // La grille se lit de droite à gauche : « suivant » va vers la gauche.
    const step = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = Math.min(columns, Math.max(1, column + step))
    if (next !== column) onColumn?.(next, offset)
  }

  return (
    <>
      <div className="grid-cursor" style={{ ...style, background: color }} />
      {onColumn && (
        <div
          role="slider"
          tabIndex={0}
          className="grid-column-handle"
          aria-label="Marqueur de colonne"
          aria-orientation="horizontal"
          aria-valuemin={1}
          aria-valuemax={columns}
          aria-valuenow={shown.column}
          aria-valuetext={`Colonne ${shown.column} sur ${columns}`}
          style={{ ...style, '--cursor-color': color } as CSSProperties}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onKeyDown={handleKey}
        />
      )}
    </>
  )
}

/** Le rang suivi : surligné (voile léger et trait autour), ou nu au milieu d'un voile sur le reste de la grille ; ou rien. */
function RowMarker({ grid, row, mode, colors }: { grid: GridProposal; row: number; mode: RowMarkerMode; colors: MarkerColors }) {
  const { box } = grid
  if (mode === 'off') return null
  const { top, bottom } = rowBand(grid, row)
  const across = { left: pct(box.left), width: pct(box.right - box.left) }
  if (mode === 'band') {
    return <div className="grid-band" style={{ ...across, top: pct(top), height: pct(bottom - top), background: tint(colors.row, BAND_ALPHA), outlineColor: colors.row }} />
  }
  const veils = [
    { key: 'above', from: box.top, to: top },
    { key: 'below', from: bottom, to: box.bottom },
  ].filter(({ from, to }) => to - from > EPSILON)
  return veils.map(({ key, from, to }) => (
    <div key={key} className="grid-veil" style={{ ...across, top: pct(from), height: pct(to - from), background: tint(colors.veil, VEIL_ALPHA) }} />
  ))
}

/** Les filets du cadre : un seul tracé, `columns + 1` verticaux et `rows + 1` horizontaux. */
function linesPath({ box, columns, rows, columnCuts, rowCuts }: GridProposal): string {
  const width = box.right - box.left
  const height = box.bottom - box.top
  const verticals = edgesOf(columns, columnCuts).map((edge) => `M${box.left + edge * width} ${box.top}V${box.bottom}`)
  const horizontals = edgesOf(rows, rowCuts).map((edge) => `M${box.left} ${box.top + edge * height}H${box.right}`)
  return [...verticals, ...horizontals].join('')
}

/** La ligne qu'on règle, plus épaisse que les filets : un trait entier d'un bord à l'autre du cadre. */
function SelectedLine({ grid, axis, line }: { grid: GridProposal; axis: Axis; line: number }) {
  const { box } = grid
  const at = linePosition(grid, axis, line)
  return axis === 'column' ? (
    <line className="grid-line-selected" x1={at} x2={at} y1={box.top} y2={box.bottom} />
  ) : (
    <line className="grid-line-selected" x1={box.left} x2={box.right} y1={at} y2={at} />
  )
}

/**
 * La grille repérée, par-dessus la page du PDF et dans son repère (fractions de la page : 0–1). Les
 * traits gardent la même épaisseur à l'écran quel que soit le zoom ; seules les poignées reçoivent le toucher.
 */
/**
 * Les cases colorées : un aplat opaque, qui remplace la couleur de la case (retour QA du 11 déc. : une couleur claire doit
 * pouvoir couvrir une case sombre). Leur contour, en un seul tracé, redessine le quadrillage qu'elles cachent.
 */
/** Le `fill-opacity` d'une case ; rien pour une couleur opaque. */
const fillOpacityOf = (percent: number | undefined) => (percent === undefined || percent >= 100 ? undefined : percent / 100)

function MarkCells({ grid, marks, proposed, opacity }: { grid: GridProposal; marks: GridMarks; proposed: ReadonlySet<string>; opacity: Readonly<Record<string, number>> | undefined }) {
  const cells = Object.entries(marks).map(([key, color]) => {
    const [row = 0, column = 0] = key.split(',').map(Number)
    const { top, bottom } = rowBand(grid, row)
    const { left, right } = columnBand(grid, column)
    return { key, color, x: left, y: top, width: right - left, height: bottom - top }
  })
  return (
    <>
      {cells.map(({ key, color, x, y, width, height }) => (
        <rect key={key} className={proposed.has(key) ? 'grid-mark grid-proposal' : 'grid-mark'} data-cell={key} fill={color} fillOpacity={fillOpacityOf(opacity?.[color])} x={x} y={y} width={width} height={height} />
      ))}
      <path className="grid-mark-lines" d={cells.map(({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}Z`).join('')} />
    </>
  )
}

/** Le nombre de cases de chaque suite de plus de 3, au milieu de la suite. */
function RunNumbers({ grid, marks }: { grid: GridProposal; marks: GridMarks }) {
  const { columns, rows } = grid
  const rowsWithMarks = Array.from({ length: rows }, (_, index) => index + 1).filter((row) =>
    Array.from({ length: columns }, (_, index) => markKey(row, index + 1)).some((key) => marks[key] !== undefined),
  )
  return rowsWithMarks.flatMap((row) =>
    markRuns({ columns, marks }, row).map((run) => {
      const { top, bottom } = rowBand(grid, row)
      const { left } = columnBand(grid, run.start + run.length - 1)
      const { right } = columnBand(grid, run.start)
      return (
        <span
          key={`${row},${run.start}`}
          className="grid-run"
          style={{
            left: `${left * 100}%`,
            top: `${top * 100}%`,
            width: `${(right - left) * 100}%`,
            height: `${(bottom - top) * 100}%`,
            '--digits': String(run.length).length,
          } as CSSProperties}
        >
          <span>{run.length}</span>
        </span>
      )
    }),
  )
}

/** Les numéros de rang (à gauche, 1 en bas) et de colonne (en haut, 1 à droite), à côté de la grille. */
function AxisNumbers({ grid, current, color }: { grid: GridProposal; current?: number | undefined; color: string }) {
  const { box, columns, rows } = grid
  const rowNumbers = Array.from({ length: rows }, (_, index) => rows - index).filter((n) => labelled(n, rows))
  // La colonne du trait porte toujours son numéro, même quand les autres sont espacés.
  const columnNumbers = Array.from({ length: columns }, (_, index) => columns - index).filter((n) => labelled(n, columns) || n === current)
  return (
    <>
      {rowNumbers.map((n) => {
        const { top, bottom } = rowBand(grid, n)
        return (
          <span key={`r${n}`} className="grid-row-number" style={{ right: `${(1 - box.left) * 100}%`, top: `${((top + bottom) / 2) * 100}%` }}>
            {n}
          </span>
        )
      })}
      {columnNumbers.map((n) => {
        const { left, right } = columnBand(grid, n)
        return (
          <span
            key={`c${n}`}
            className={n === current ? 'grid-column-number current' : 'grid-column-number'}
            style={{ left: `${((left + right) / 2) * 100}%`, bottom: `${(1 - box.top) * 100}%`, ...(n === current ? { background: color, color: readableOn(color) } : {}) }}
          >
            {n}
          </span>
        )
      })}
    </>
  )
}

export function GridOverlay({ mode, row = 1, column = 1, offset = MIDDLE_OFFSET, columnHidden = false, rowMode = 'band', colors = DEFAULT_COLORS, onCorner, lines, marks, showRuns = false, numbered = false, label, onColumn, lineAxis = 'column', line = 0, onLine, proposal, markOpacity, ...grid }: GridOverlayProps) {
  const { box } = grid
  // Les cases proposées s'affichent comme elles seront une fois validées : dans la couleur choisie (retour QA).
  const shownMarks = proposal ? paintMarks(marks, proposal.cells, proposal.color) : marks
  const proposed = new Set(proposal?.cells)
  return (
    <div className="grid-overlay" data-mode={mode}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {(mode === 'track' || mode === 'paint') && shownMarks && <MarkCells grid={grid} marks={shownMarks} proposed={proposed} opacity={markOpacity} />}
        {mode === 'track' ? null : (
          <>
            <g className="grid-lines">
              <path d={linesPath(grid)} />
            </g>
            <rect className="grid-frame" x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top} />
            {mode === 'manual' && onLine && line > 0 && <SelectedLine grid={grid} axis={lineAxis} line={line} />}
          </>
        )}
      </svg>
      {mode === 'track' && (
        <>
          {/* Les marqueurs sont translucides et posés autour ou à côté des cases : rien n'est caché, les gribouillis (au-dessus) gardent leur couleur. */}
          <RowMarker grid={grid} row={row} mode={rowMode} colors={colors} />
          {!columnHidden && <ColumnCursor grid={grid} column={column} offset={offset} color={colors.column} onColumn={onColumn} />}
        </>
      )}
      {(mode === 'track' || mode === 'paint') && showRuns && shownMarks && <RunNumbers grid={grid} marks={shownMarks} />}
      {(mode === 'track' || mode === 'paint') && numbered && <AxisNumbers grid={grid} current={mode === 'track' && !columnHidden ? column : undefined} color={colors.column} />}
      {mode === 'other' && label && (
        <span className="grid-name" style={{ left: `${box.left * 100}%`, top: `${box.top * 100}%` }}>
          {label}
        </span>
      )}
      {mode === 'manual' && onCorner && (
        <>
          <Handle corner="topLeft" x={box.left} y={box.top} onCorner={onCorner} />
          <Handle corner="topRight" x={box.right} y={box.top} onCorner={onCorner} />
          <Handle corner="bottomLeft" x={box.left} y={box.bottom} onCorner={onCorner} />
          <Handle corner="bottomRight" x={box.right} y={box.bottom} onCorner={onCorner} />
          {onLine && line > 0 && <LineHandle grid={grid} axis={lineAxis} line={line} onLine={onLine} lines={lines} />}
        </>
      )}
    </div>
  )
}
