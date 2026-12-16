import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import {
  beginPinch,
  cellAt,
  colLabelStep,
  colLeft,
  columnAt,
  isFit,
  isLowDetail,
  panBy,
  pinchView,
  rowLabelStep,
  zoomAt,
  zoomPercent,
  type Chart,
  type MagicMarker,
  type Overrides,
  type PinchStart,
  type Point,
  type View,
} from '../../domain/charts'
import { MIDDLE_OFFSET } from '../../domain/counters'
import { DEFAULT_MARKER_STYLE, markerColorsOf, readableOn, type MarkerColors, type RowMarkerMode } from '../../domain/projects'
import { ChartCells } from './ChartCells'
import { GridLines, RowOverlay } from './ChartOverlay'
import { CELL_HEIGHT, CELL_WIDTH, geometryOf } from './demoChart'
import { useChartView } from './useChartView'
import './chart.css'

const TAP_MS = 280
const TAP_SLOP_PX = 30
const MOVE_SLOP_PX = 6
const PINCH_COOLDOWN_MS = 300
const BADGE_MS = 1100
const WHEEL_ZOOM_SPEED = 0.01
const LABEL_MARGIN_PX = 12
const GRIP_RADIUS_PX = 13
const NO_OVERRIDES: Overrides = {}
const DEFAULT_COLORS = markerColorsOf(DEFAULT_MARKER_STYLE, 1)
/** Crans du trait dans une case. */
const OFFSET_STEPS = 20

type Gesture =
  | { readonly type: 'pan'; readonly origin: Point; readonly view: View; moved: boolean }
  | { readonly type: 'pinch'; readonly start: PinchStart }

interface ChartViewProps {
  readonly chart: Chart
  readonly markers: readonly MagicMarker[]
  readonly overrides?: Overrides
  readonly showRunCounts?: boolean
  readonly row: number
  readonly stitch: number
  readonly mode: RowMarkerMode
  /** Place du trait dans sa colonne (0 à 1) et couleurs choisies pour les marqueurs. */
  readonly offset?: number | undefined
  /** Marqueur de colonne masqué : les numéros restent, sans poignée ni trait, et toucher la grille ne la déplace pas. */
  readonly columnHidden?: boolean
  readonly colors?: MarkerColors
  /** `offset` absent : on change de colonne sans déplacer le trait dans la case (clavier). */
  readonly onSelectColumn: (stitch: number, offset?: number) => void
  /** Édition des marqueurs : un tap renvoie la case touchée au lieu de marquer la colonne (pas de double-tap de zoom). */
  readonly onTapCell?: ((cell: { readonly row: number; readonly stitch: number }) => void) | undefined
  /** Case d'exemple à entourer pendant l'édition. */
  readonly sample?: { readonly row: number; readonly stitch: number } | null
}

const COLUMN_PAGE_STEP = 10

/** Colonne visée par une touche du curseur de colonne, ou `undefined` si la touche n'en pilote aucune. */
function columnAfterKey(key: string, stitch: number, cols: number): number | undefined {
  const clamp = (column: number) => Math.max(1, Math.min(cols, column))
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return clamp(stitch + 1)
    case 'ArrowRight':
    case 'ArrowDown':
      return clamp(stitch - 1)
    case 'PageUp':
      return clamp(stitch + COLUMN_PAGE_STEP)
    case 'PageDown':
      return clamp(stitch - COLUMN_PAGE_STEP)
    case 'Home':
      return 1
    case 'End':
      return cols
    default:
      return undefined
  }
}

/**
 * La grille : une image dans un conteneur fixe (un seul `transform`), déplaçable au doigt,
 * zoomable au pincement ET aux boutons, double-tap = tout voir ⇄ zoom de travail.
 * Numéros hors de l'image, poignée de colonne glissable à tout niveau de zoom.
 */
export function ChartView({
  chart,
  markers,
  overrides = NO_OVERRIDES,
  showRunCounts = true,
  row,
  stitch,
  mode,
  offset = MIDDLE_OFFSET,
  columnHidden = false,
  colors = DEFAULT_COLORS,
  onSelectColumn,
  onTapCell,
  sample = null,
}: ChartViewProps) {
  const geometry = useMemo(() => geometryOf(chart), [chart])
  const { frame, view, measure, goTo, current, stop, zoomBy, toggle } = useChartView(geometry, row, stitch)
  const viewportRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const lastPinchEnd = useRef(0)
  const lastTap = useRef({ time: 0, x: 0, y: 0 })
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const badgeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [badgeVisible, setBadgeVisible] = useState(false)

  const flashBadge = useCallback(() => {
    setBadgeVisible(true)
    clearTimeout(badgeTimer.current)
    badgeTimer.current = setTimeout(() => setBadgeVisible(false), BADGE_MS)
  }, [])

  useEffect(
    () => () => {
      clearTimeout(tapTimer.current)
      clearTimeout(badgeTimer.current)
    },
    [],
  )

  // Taille du conteneur : tout part de là (zoom « tout voir », zoom de travail).
  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) measure({ width: rect.width, height: rect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [measure])

  const toLocal = useCallback((event: { clientX: number; clientY: number }): Point => {
    const rect = viewportRef.current?.getBoundingClientRect()
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
  }, [])

  // Ctrl + molette : zoom ; molette seule : déplacement (écouteur non passif pour pouvoir bloquer le défilement de la page).
  useEffect(() => {
    const element = viewportRef.current
    if (!element || !frame) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      stop()
      const from = current()
      if (event.ctrlKey) {
        const at = toLocal(event)
        goTo(zoomAt(frame, from, from.scale * Math.exp(-event.deltaY * WHEEL_ZOOM_SPEED), at.x, at.y))
        flashBadge()
      } else {
        goTo(panBy(frame, from, -event.deltaX, -event.deltaY))
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [frame, stop, current, goTo, toLocal, flashBadge])

  const startGesture = () => {
    const points = [...pointers.current.values()]
    const [a, b] = points
    if (a && b) gesture.current = { type: 'pinch', start: beginPinch(current(), a, b) }
    else if (a) gesture.current = { type: 'pan', origin: a, view: current(), moved: false }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!frame) return
    stop()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, toLocal(event))
    startGesture()
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!frame || !active || !pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, toLocal(event))
    const [a, b] = [...pointers.current.values()]
    if (active.type === 'pinch' && a && b) {
      goTo(pinchView(frame, active.start, a, b))
      flashBadge()
    } else if (active.type === 'pan' && a) {
      const dx = a.x - active.origin.x
      const dy = a.y - active.origin.y
      if (!active.moved && Math.hypot(dx, dy) < MOVE_SLOP_PX) return
      active.moved = true
      goTo(panBy(frame, active.view, dx, dy))
    }
  }

  /** La colonne sous un point du conteneur, et la place du point dans la case (par crans : pas une écriture par pixel). */
  const cursorUnder = (screenX: number) => {
    const shown = current()
    const column = columnAt(frame as NonNullable<typeof frame>, shown, screenX)
    const inCell = ((screenX - shown.x) / shown.scale - colLeft(geometry, column)) / CELL_WIDTH
    return { column, offset: Math.round(Math.min(1, Math.max(0, inCell)) * OFFSET_STEPS) / OFFSET_STEPS }
  }

  // Un tap marque la colonne (après un court délai pour laisser place au double-tap) ; double-tap : tout voir ⇄ zoom de travail.
  const handleTap = (point: Point) => {
    if (!frame) return
    if (onTapCell) {
      const cell = cellAt(frame, current(), point)
      if (cell) onTapCell(cell)
      return
    }
    const now = Date.now()
    const previous = lastTap.current
    if (now - previous.time < TAP_MS && Math.hypot(point.x - previous.x, point.y - previous.y) < TAP_SLOP_PX) {
      clearTimeout(tapTimer.current)
      lastTap.current = { time: 0, x: 0, y: 0 }
      toggle()
      flashBadge()
      return
    }
    lastTap.current = { time: now, x: point.x, y: point.y }
    if (columnHidden) return
    const place = cursorUnder(point.x)
    clearTimeout(tapTimer.current)
    tapTimer.current = setTimeout(() => onSelectColumn(place.column, place.offset), TAP_MS)
  }

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    const ended = gesture.current
    pointers.current.delete(event.pointerId)
    if (ended?.type === 'pinch') lastPinchEnd.current = Date.now()
    if (pointers.current.size > 0) {
      startGesture()
      return
    }
    gesture.current = null
    const wasTap =
      event.type === 'pointerup' && ended?.type === 'pan' && !ended.moved && Date.now() - lastPinchEnd.current > PINCH_COOLDOWN_MS
    if (wasTap) handleTap(toLocal(event))
  }

  // Poignée de colonne : glisser dans la bande de numéros.
  const selectColumnAt = (event: PointerEvent<HTMLDivElement>) => {
    if (!frame) return
    const place = cursorUnder(toLocal(event).x)
    onSelectColumn(place.column, place.offset)
  }
  const handleStripDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    selectColumnAt(event)
  }
  const handleStripMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) selectColumnAt(event)
  }
  const handleStripKey = (event: KeyboardEvent<HTMLDivElement>) => {
    // Colonne 1 à droite : aller vers la gauche, c'est monter dans les numéros. Haut/bas sont le sens
    // ARIA des curseurs (c'est ce qu'envoient VoiceOver et TalkBack).
    const target = columnAfterKey(event.key, stitch, chart.cols)
    if (target === undefined) return
    event.preventDefault()
    onSelectColumn(target)
  }

  const scale = view.scale
  const viewportSize = frame?.viewport ?? { width: 0, height: 0 }
  const fit = frame ? isFit(frame, scale) : false
  const lowDetail = frame ? isLowDetail(frame, scale) : false

  const colStep = colLabelStep(CELL_WIDTH * scale)
  const rowStep = rowLabelStep(CELL_HEIGHT * scale)
  const colLabels = []
  for (let c = 1; c <= chart.cols; c++) {
    const x = view.x + (colLeft(geometry, c) + CELL_WIDTH / 2) * scale
    const visible = x > -LABEL_MARGIN_PX && x < viewportSize.width + LABEL_MARGIN_PX
    if (visible && (c % colStep === 0 || (c === stitch && !columnHidden) || (c === 1 && colStep <= 2))) colLabels.push({ c, x })
  }
  const rowLabels = []
  for (let r = 1; r <= chart.rows; r++) {
    const y = view.y + (chart.rows - r + 0.5) * CELL_HEIGHT * scale
    const visible = y > -LABEL_MARGIN_PX && y < viewportSize.height + LABEL_MARGIN_PX
    if (visible && (r % rowStep === 0 || r === row || (r === 1 && rowStep <= 5))) rowLabels.push({ r, y })
  }
  const gripX = Math.max(
    GRIP_RADIUS_PX,
    Math.min(viewportSize.width - GRIP_RADIUS_PX, view.x + (colLeft(geometry, stitch) + CELL_WIDTH * offset) * scale),
  )
  const columnPill = { background: colors.column, color: readableOn(colors.column) }

  const contentStyle = {
    width: chart.cols * CELL_WIDTH,
    height: chart.rows * CELL_HEIGHT,
    transform: `translate(${view.x.toFixed(2)}px, ${view.y.toFixed(2)}px) scale(${scale.toFixed(4)})`,
    '--ik': (1 / scale).toFixed(3),
  } as CSSProperties

  return (
    <div className="chart-block">
      <div className="chart-wrap" data-mode={mode}>
        <div className="chart-corner" />
        <div
          className="col-strip"
          {...(columnHidden
            ? {}
            : {
                role: 'slider',
                tabIndex: 0,
                'aria-label': 'Colonne en cours',
                'aria-valuemin': 1,
                'aria-valuemax': chart.cols,
                'aria-valuenow': stitch,
                'aria-valuetext': `maille ${stitch} sur ${chart.cols}`,
                onPointerDown: handleStripDown,
                onPointerMove: handleStripMove,
                onKeyDown: handleStripKey,
              })}
        >
          {colLabels.map(({ c, x }) => {
            const current = c === stitch && !columnHidden
            return (
              <span key={c} className={current ? 'on' : undefined} style={{ transform: `translateX(${x.toFixed(1)}px)`, ...(current ? columnPill : {}) }} aria-hidden="true">
                {c}
              </span>
            )
          })}
          {!columnHidden && (
            <div className="grip" style={{ transform: `translateX(${gripX.toFixed(1)}px)`, ...columnPill }} aria-hidden="true">
              {stitch}
            </div>
          )}
        </div>
        <div className="row-labels" aria-hidden="true">
          {rowLabels.map(({ r, y }) => (
            <span key={r} className={r === row ? 'cur' : undefined} style={{ transform: `translateY(${y.toFixed(1)}px)` }}>
              {r}
            </span>
          ))}
        </div>
        <div
          ref={viewportRef}
          className="chart-viewport"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <div className="chart-content" style={contentStyle}>
            <svg
              width={chart.cols * CELL_WIDTH}
              height={chart.rows * CELL_HEIGHT}
              role="img"
              aria-label={`Grille de ${chart.cols} colonnes et ${chart.rows} rangs. Rang ${row}${columnHidden ? '' : `, maille ${stitch}`}.`}
            >
              <rect className="chart-paper" width="100%" height="100%" />
              <ChartCells chart={chart} markers={markers} overrides={overrides} showRunCounts={showRunCounts} lowDetail={lowDetail} />
              <GridLines geometry={geometry} />
              <RowOverlay geometry={geometry} row={row} stitch={stitch} offset={offset} columnHidden={columnHidden} colors={colors} mode={mode} sample={sample} />
            </svg>
          </div>
        </div>
        <output className="zoom-badge" data-visible={badgeVisible}>
          {frame ? (fit ? 'Tout voir' : `${zoomPercent(frame, scale)} %`) : ''}
        </output>
      </div>
      <div className="zoom-controls" role="group" aria-label="Zoom de la grille">
        <button type="button" aria-label="Zoom arrière" onClick={() => { zoomBy('out'); flashBadge() }}>
          −
        </button>
        <button type="button" aria-label="Tout voir ou zoom de travail" aria-pressed={fit} onClick={() => { toggle(); flashBadge() }}>
          ⤢
        </button>
        <button type="button" aria-label="Zoom avant" onClick={() => { zoomBy('in'); flashBadge() }}>
          ＋
        </button>
      </div>
    </div>
  )
}
