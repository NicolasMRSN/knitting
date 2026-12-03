import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from 'react'
import {
  beginPinch,
  clampView,
  panBy,
  pinchView,
  zoomAt,
  type PinchStart,
  type Point,
  type Size,
  type View,
} from '../../domain/charts'
import { FULL_PAGE, fitWidthView, regionFrame, renderScale, visibleRegion, type Region } from '../../domain/documents'
import type { PdfDocumentHandle } from './pdfEngine'

const ZOOM_STEP = 1.25
const WHEEL_ZOOM_SPEED = 0.002
/** En dessous, le conteneur est masqué ou en cours de mise en page : on ne calcule rien. */
const MIN_VIEWPORT_PX = 30

type Gesture =
  | { readonly type: 'pinch'; readonly start: PinchStart }
  | { readonly type: 'pan'; readonly origin: Point; readonly view: View }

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
  readonly ref?: Ref<PageViewHandle>
}

/**
 * Une page du PDF, ou une zone de page, dans un conteneur fixe : une seule transformation (échelle +
 * déplacement), comme la grille (CLAUDE.md règle 9). Glisser, pincer à deux doigts et boutons −/＋ ;
 * jamais un geste seul. Le parent change de `key` à chaque page ou capture : la vue repart à la largeur.
 */
export function PageView({ handle, page, label, region = FULL_PAGE, ref }: PageViewProps) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 })
  const [pageSize, setPageSize] = useState<Size | null>(null)
  const [userView, setUserView] = useState<View | null>(null)
  const [renderFailed, setRenderFailed] = useState(false)

  const ready = pageSize !== null && viewport.width >= MIN_VIEWPORT_PX && viewport.height >= MIN_VIEWPORT_PX
  const frame = ready ? regionFrame(pageSize, region, viewport) : null
  const view = frame ? clampView(frame, userView ?? fitWidthView(frame)) : null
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

  useImperativeHandle(ref, () => ({ visibleRegion: () => (frame && view ? visibleRegion(frame, view, region) : null) }), [frame, view, region])

  const toLocal = (event: { clientX: number; clientY: number }): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
  }

  // Ctrl + molette : zoom ; molette seule : déplacement (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const element = surfaceRef.current
    if (!element || !frame || !view) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (event.ctrlKey) {
        const rect = element.getBoundingClientRect()
        const at = { x: event.clientX - rect.left, y: event.clientY - rect.top }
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
    else if (a) gesture.current = { type: 'pan', origin: a, view }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Les boutons −/＋ sont dans la surface : s'ils ne reçoivent pas leur clic, le zoom ne marche pas.
    if (event.target instanceof Element && event.target.closest('.notes-zoom')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, toLocal(event))
    startGesture()
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!frame || !active || !pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, toLocal(event))
    const [a, b] = [...pointers.current.values()]
    if (active.type === 'pinch' && a && b) setUserView(pinchView(frame, active.start, a, b))
    else if (active.type === 'pan' && a) setUserView(panBy(frame, active.view, a.x - active.origin.x, a.y - active.origin.y))
  }

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    gesture.current = null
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
        }
      : undefined

  return (
    <div
      ref={surfaceRef}
      className="notes-surface"
      data-testid="notes-surface"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      {contentStyle && (
        <div className="notes-page" role="img" aria-label={label} style={contentStyle}>
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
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
