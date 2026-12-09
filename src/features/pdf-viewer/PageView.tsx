import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type Ref } from 'react'
import { beginPinch, clampView, fitView, panBy, pinchView, zoomAt, type PinchStart, type Point, type Size, type View } from '../../domain/charts'
import {
  FULL_PAGE,
  fitWidthView,
  localToPagePoint,
  regionFrame,
  renderScale,
  strokeAt,
  visibleRegion,
  type InkPoint,
  type Region,
  type Stroke,
} from '../../domain/documents'
import type { InkSettings, InkTool } from './InkBar'
import { InkLayer, type LiveStroke } from './InkLayer'
import type { PdfDocumentHandle } from './pdfEngine'

const ZOOM_STEP = 1.25
const WHEEL_ZOOM_SPEED = 0.002
/** En dessous, le conteneur est masqué ou en cours de mise en page : on ne calcule rien. */
const MIN_VIEWPORT_PX = 30
/** Rayon de la gomme sous le doigt, en pixels d'écran (donc plus petit sur la page quand on zoome). */
const ERASER_RADIUS_PX = 14
/** Un doigt qui bouge de moins que ça entre le toucher et le relâché a tapé : il n'a pas déplacé la vue. */
const TAP_SLOP_PX = 8

type Gesture =
  | { readonly type: 'pinch'; readonly start: PinchStart }
  | { readonly type: 'pan'; readonly origin: Point; readonly view: View }
  | { readonly type: 'draw' }
  | { readonly type: 'erase' }

/** Ce que le parent peut demander à la vue : la zone de la page qu'on regarde en ce moment (pour « ＋ »). */
export interface PageViewHandle {
  /** Zone visible, en coordonnées normalisées de la page ; `null` tant que la page n'est pas prête. */
  visibleRegion(): Region | null
}

interface PageViewProps {
  readonly handle: PdfDocumentHandle
  readonly page: number
  readonly label: string
  /** Zone de la page à montrer (une capture) ; la page entière par défaut. */
  readonly region?: Region
  /** Vue de départ : la largeur du conteneur (une page, texte en haut) ou « tout voir » (une grille, rang 1 en bas). */
  readonly start?: 'width' | 'all'
  readonly ref?: Ref<PageViewHandle>
  /** Gribouillis du document ; seuls ceux de `page` sont dessinés. */
  readonly strokes?: readonly Stroke[]
  /** Outil de dessin ; `null` ou absent : la vue se déplace et zoome au doigt, sans dessiner. */
  readonly ink?: (InkSettings & { readonly tool: Exclude<InkTool, 'hand'> }) | null
  /** Un trait terminé, en fractions de la page. */
  readonly onStroke?: (points: readonly InkPoint[]) => void
  /** La gomme a touché ce trait. */
  readonly onErase?: (id: string) => void
  /** Calque posé sur la page, dans son repère (la grille repérée). Il suit le zoom ; `--page-scale` donne l'échelle pour garder de quoi attraper. */
  readonly overlay?: ReactNode
  /** Un tap (sans déplacement) sur la page, en fractions de la page entière (0–1) ; ni pendant le dessin ni à deux doigts. */
  readonly onTap?: (point: InkPoint) => void
}

/**
 * Une page du PDF, ou une zone de page, dans un conteneur fixe : une seule transformation (échelle +
 * déplacement), comme la grille (CLAUDE.md règle 9). Glisser, pincer à deux doigts et boutons −/＋ ;
 * jamais un geste seul. Le parent change de `key` à chaque page ou capture : la vue repart à la largeur.
 */
export function PageView({ handle, page, label, region = FULL_PAGE, start = 'width', ref, strokes = [], ink = null, onStroke, onErase, overlay, onTap }: PageViewProps) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 })
  const [pageSize, setPageSize] = useState<Size | null>(null)
  const [userView, setUserView] = useState<View | null>(null)
  const [renderFailed, setRenderFailed] = useState(false)
  // Trait en cours (points en fractions de la page) et traits déjà gommés pendant ce geste.
  const inking = useRef<InkPoint[]>([])
  const erased = useRef(new Set<string>())
  // Le tap en attente : où le doigt s'est posé ; abandonné dès qu'il bouge ou qu'un deuxième doigt arrive.
  const tapStart = useRef<Point | null>(null)
  const [live, setLive] = useState<LiveStroke | null>(null)

  const ready = pageSize !== null && viewport.width >= MIN_VIEWPORT_PX && viewport.height >= MIN_VIEWPORT_PX
  const frame = ready ? regionFrame(pageSize, region, viewport) : null
  const view = frame ? clampView(frame, userView ?? (start === 'all' ? fitView(frame) : fitWidthView(frame))) : null
  const pixelScale = view ? renderScale(view.scale, window.devicePixelRatio || 1) : null

  useEffect(() => {
    let cancelled = false
    void handle.pageSize(page).then((size) => {
      if (!cancelled) setPageSize(size)
    })
    return () => {
      cancelled = true
    }
  }, [handle, page])

  useEffect(() => {
    const element = surfaceRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setViewport({ width: rect.width, height: rect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || pixelScale === null) return
    const task = handle.render(page, pixelScale, canvas, region)
    task.done.then(
      () => setRenderFailed(false),
      () => setRenderFailed(true),
    )
    return () => task.cancel()
  }, [handle, page, pixelScale, pageSize, region])

  useImperativeHandle(
    ref,
    () => ({
      visibleRegion: () => (frame && view ? visibleRegion(frame, view, region) : null),
    }),
    [frame, view, region],
  )

  const toLocal = (event: { clientX: number; clientY: number }): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    }
  }

  // Ctrl + molette : zoom ; molette seule : déplacement (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const element = surfaceRef.current
    if (!element || !frame || !view) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (event.ctrlKey) {
        const rect = element.getBoundingClientRect()
        const at = {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        }
        setUserView(zoomAt(frame, view, view.scale * Math.exp(-event.deltaY * WHEEL_ZOOM_SPEED), at.x, at.y))
      } else {
        setUserView(panBy(frame, view, -event.deltaX, -event.deltaY))
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [frame, view])

  const startGesture = () => {
    if (!view) return
    const [a, b] = [...pointers.current.values()]
    if (a && b) gesture.current = { type: 'pinch', start: beginPinch(view, a, b) }
    else if (a && !ink) gesture.current = { type: 'pan', origin: a, view }
  }

  const cancelInk = () => {
    gesture.current = null
    inking.current = []
    erased.current.clear()
    setLive(null)
  }

  const eraseAt = (point: InkPoint) => {
    if (!view || !pageSize) return
    const hit = strokeAt(strokes, page, point, ERASER_RADIUS_PX / view.scale, pageSize)
    if (!hit || erased.current.has(hit.id)) return
    erased.current.add(hit.id)
    onErase?.(hit.id)
  }

  const beginInk = (local: Point) => {
    if (!ink || !view || !pageSize) return
    const point = localToPagePoint(local, view, region, pageSize)
    if (ink.tool === 'eraser') {
      gesture.current = { type: 'erase' }
      return eraseAt(point)
    }
    gesture.current = { type: 'draw' }
    inking.current = [point]
    setLive({
      kind: ink.tool,
      size: ink.size,
      color: ink.color,
      points: [point],
    })
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Les boutons −/＋ sont dans la surface : s'ils ne reçoivent pas leur clic, le zoom ne marche pas.
    if (event.target instanceof Element && event.target.closest('.notes-zoom')) return
    // Un clic droit ou du milieu n'est ni un trait ni un déplacement.
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const alone = pointers.current.size === 0
    pointers.current.set(event.pointerId, toLocal(event))
    tapStart.current = alone && !ink && onTap ? toLocal(event) : null
    if (ink && alone) return beginInk(toLocal(event))
    // Un deuxième doigt : on abandonne le trait en cours et on pince pour zoomer.
    if (gesture.current?.type === 'draw' || gesture.current?.type === 'erase') cancelInk()
    startGesture()
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!frame || !active || !pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, toLocal(event))
    const start = tapStart.current
    if (start && Math.hypot(toLocal(event).x - start.x, toLocal(event).y - start.y) > TAP_SLOP_PX) tapStart.current = null
    const [a, b] = [...pointers.current.values()]
    if (active.type === 'draw' || active.type === 'erase') {
      if (!view || !pageSize || !a) return
      const point = localToPagePoint(a, view, region, pageSize)
      if (active.type === 'erase') return eraseAt(point)
      inking.current.push(point)
      return setLive((previous) => previous && { ...previous, points: [...inking.current] })
    }
    if (active.type === 'pinch' && a && b) setUserView(pinchView(frame, active.start, a, b))
    else if (active.type === 'pan' && a) setUserView(panBy(frame, active.view, a.x - active.origin.x, a.y - active.origin.y))
  }

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    const finished = gesture.current
    const interrupted = event.type === 'pointercancel'
    const tapped = tapStart.current
    tapStart.current = null
    if (tapped && !interrupted && view && pageSize) onTap?.(localToPagePoint(tapped, view, region, pageSize))
    // Un trait n'est gardé que s'il est mené à son terme : un geste interrompu ne laisse rien.
    if (finished?.type === 'draw' && !interrupted && inking.current.length > 0) onStroke?.(inking.current)
    cancelInk()
    if (pointers.current.size > 0) startGesture()
  }

  const zoomBy = (factor: number) => {
    if (frame && view) setUserView(zoomAt(frame, view, view.scale * factor, viewport.width / 2, viewport.height / 2))
  }

  const contentStyle: CSSProperties | undefined =
    view && frame
      ? {
          width: frame.geometry.cellWidth,
          height: frame.geometry.cellHeight,
          transform: `translate(${view.x.toFixed(2)}px, ${view.y.toFixed(2)}px) scale(${view.scale.toFixed(4)})`,
          '--page-scale': view.scale.toFixed(4),
        } as CSSProperties
      : undefined

  return (
    <div
      ref={surfaceRef}
      className={`notes-surface${ink ? ' drawing' : ''}`}
      data-testid="notes-surface"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      {contentStyle && (
        <div className="notes-page" role="img" aria-label={label} style={contentStyle}>
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
          {pageSize && <InkLayer strokes={strokes} page={page} pageSize={pageSize} region={region} live={live} />}
          {overlay}
        </div>
      )}
      {renderFailed && (
        <p role="alert" className="notes-error">
          Impossible d'afficher cette page.
        </p>
      )}
      <div className="notes-zoom">
        <button type="button" aria-label="Dézoomer les notes" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          −
        </button>
        <button type="button" aria-label="Zoomer les notes" onClick={() => zoomBy(ZOOM_STEP)}>
          ＋
        </button>
      </div>
    </div>
  )
}
