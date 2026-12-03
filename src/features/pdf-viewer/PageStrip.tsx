import { useEffect, useRef } from 'react'
import { stepPage } from '../../domain/documents'
import type { PdfDocumentHandle } from './pdfEngine'

/** Largeur en pixels du dessin d'une vignette (≈ 2 × sa taille à l'écran : net sur écran dense). */
const THUMB_RENDER_WIDTH = 104

interface PageStripProps {
  readonly handle: PdfDocumentHandle
  readonly page: number
  readonly onPage: (page: number) => void
}

interface PageThumbProps extends PageStripProps {
  readonly number: number
}

function PageThumb({ handle, page, number, onPage }: PageThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const current = page === number

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let task: ReturnType<PdfDocumentHandle['render']> | undefined
    void handle.pageSize(number).then((size) => {
      if (cancelled) return
      task = handle.render(number, THUMB_RENDER_WIDTH / size.width, canvas)
      // Vignette décorative : si elle échoue, la page reste ouvrable et son erreur s'affichera dans les notes.
      task.done.catch(() => undefined)
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [handle, number])

  useEffect(() => {
    if (current) buttonRef.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [current])

  return (
    <button
      ref={buttonRef}
      type="button"
      className="pdf-thumb"
      aria-label={`Page ${number}`}
      aria-current={current ? 'true' : undefined}
      onClick={() => onPage(number)}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      <span aria-hidden="true">{number}</span>
    </button>
  )
}

/** Bandeau des pages du PDF, au-dessus de la grille : vignettes défilantes, précédente / suivante (CLAUDE.md règle 8). */
export function PageStrip({ handle, page, onPage }: PageStripProps) {
  const numbers = Array.from({ length: handle.pageCount }, (_, index) => index + 1)
  return (
    <div className="pdf-strip" role="group" aria-label="Pages du PDF">
      <button
        type="button"
        className="pdf-step"
        aria-label="Page précédente"
        disabled={page <= 1}
        onClick={() => onPage(stepPage(page, handle.pageCount, -1))}
      >
        ‹
      </button>
      <div className="pdf-thumbs">
        {numbers.map((number) => (
          <PageThumb key={number} handle={handle} page={page} number={number} onPage={onPage} />
        ))}
      </div>
      <button
        type="button"
        className="pdf-step"
        aria-label="Page suivante"
        disabled={page >= handle.pageCount}
        onClick={() => onPage(stepPage(page, handle.pageCount, 1))}
      >
        ›
      </button>
    </div>
  )
}
