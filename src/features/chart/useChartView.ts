import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  centerOn,
  clampView,
  easeOutCubic,
  ensureColVisible,
  ensureRowVisible,
  fitView,
  isFit,
  lerpView,
  toggleFit,
  workScale,
  zoomAt,
  type ChartGeometry,
  type Frame,
  type Size,
  type View,
} from '../../domain/charts'

const ANIMATION_MS = 200
const ZOOM_STEP = 1.25
/** En dessous, l'onglet est masqué ou en cours de mise en page : on ne calcule rien. */
const MIN_VIEWPORT_PX = 60
const UNMEASURED: View = { scale: 1, x: 0, y: 0 }

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export interface ChartViewApi {
  /** `null` tant que le conteneur n'est pas mesuré. */
  readonly frame: Frame | null
  readonly view: View
  readonly measure: (size: Size) => void
  /** Pose la vue d'un coup (pendant un geste) ; `smooth` la fait glisser en 200 ms. */
  readonly goTo: (target: View, smooth?: boolean) => void
  /** Vue visée : celle de l'animation en cours, sinon la vue courante. */
  readonly current: () => View
  /** Arrête l'animation en cours là où elle est (un doigt se pose sur la grille). */
  readonly stop: () => void
  readonly zoomBy: (direction: 'in' | 'out') => void
  readonly toggle: () => void
}

/**
 * Branche la géométrie pure (domaine) sur React : état de la vue, animation, suivi du rang et
 * de la colonne. Aucune règle de calcul ici, seulement du câblage.
 */
export function useChartView(geometry: ChartGeometry, row: number, stitch: number): ChartViewApi {
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 })
  const [view, setView] = useState<View>(UNMEASURED)
  const viewRef = useRef<View>(UNMEASURED)
  const goalRef = useRef<View | null>(null)
  const animationRef = useRef(0)
  const previousFrameRef = useRef<Frame | null>(null)

  const ready = viewport.width >= MIN_VIEWPORT_PX && viewport.height >= MIN_VIEWPORT_PX
  const frame = useMemo<Frame | null>(
    () => (ready ? { geometry, viewport } : null),
    [ready, geometry, viewport],
  )
  // Les effets et callbacks lisent toujours le dernier cadre mesuré sans se réabonner.
  const frameRef = useRef(frame)
  useEffect(() => {
    frameRef.current = frame
  }, [frame])

  const commit = useCallback((next: View) => {
    viewRef.current = next
    setView(next)
  }, [])

  const cancelAnimation = useCallback(() => {
    cancelAnimationFrame(animationRef.current)
    goalRef.current = null
  }, [])

  const goTo = useCallback(
    (target: View, smooth = false) => {
      cancelAnimation()
      if (!smooth || prefersReducedMotion()) {
        commit(target)
        return
      }
      const from = viewRef.current
      const start = performance.now()
      goalRef.current = target
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / ANIMATION_MS)
        commit(lerpView(from, target, easeOutCubic(progress)))
        if (progress < 1) animationRef.current = requestAnimationFrame(step)
        else goalRef.current = null
      }
      animationRef.current = requestAnimationFrame(step)
    },
    [cancelAnimation, commit],
  )

  const current = useCallback(() => goalRef.current ?? viewRef.current, [])

  const measure = useCallback((size: Size) => {
    setViewport((previous) =>
      previous.width === size.width && previous.height === size.height ? previous : size,
    )
  }, [])

  // Mise en page : première fois, on centre sur le rang en cours ; ensuite « tout voir » le reste,
  // le zoom de travail reste dans les bords.
  useEffect(() => {
    if (!frame) return
    const previous = previousFrameRef.current
    previousFrameRef.current = frame
    if (!previous) goTo(centerOn(frame, workScale(frame), row, stitch))
    else if (isFit(previous, viewRef.current.scale)) goTo(fitView(frame))
    else goTo(clampView(frame, viewRef.current))
    // Le rang et la colonne ne relancent pas la mise en page : ils ont leurs propres effets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, goTo])

  // La vue ne bouge que près du bord : sinon c'est la ligne surlignée qui se déplace.
  useEffect(() => {
    const f = frameRef.current
    if (!f) return
    const target = ensureRowVisible(f, current(), row)
    if (target !== current()) goTo(target, true)
  }, [row, goTo, current])

  useEffect(() => {
    const f = frameRef.current
    if (!f) return
    const target = ensureColVisible(f, current(), stitch)
    if (target !== current()) goTo(target, true)
  }, [stitch, goTo, current])

  useEffect(() => cancelAnimation, [cancelAnimation])

  const zoomBy = useCallback(
    (direction: 'in' | 'out') => {
      const f = frameRef.current
      if (!f) return
      const from = current()
      const factor = direction === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP
      goTo(zoomAt(f, from, from.scale * factor, f.viewport.width / 2, f.viewport.height / 2), true)
    },
    [current, goTo],
  )

  const toggle = useCallback(() => {
    const f = frameRef.current
    if (f) goTo(toggleFit(f, current(), row, stitch), true)
  }, [current, goTo, row, stitch])

  return { frame, view, measure, goTo, current, stop: cancelAnimation, zoomBy, toggle }
}
