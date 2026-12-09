import type { GrayImage, PageDetection } from '../../domain/pagegrid'
import { detectInWorker } from '../../workers/detectInWorker'
import type { PdfDocumentHandle } from './pdfEngine'

/** Rien trouvé : pas de proposition, pas de filet. */
const NOTHING: PageDetection = { proposal: null, lines: { vertical: [], horizontal: [] } }

/** Largeur de rendu pour la détection : assez fine pour des filets d'un pixel, assez petite pour rester instantanée. */
const DETECTION_WIDTH_PX = 1000

// Luminance perçue (Rec. 601) : les filets colorés comptent comme de l'encre, le blanc reste blanc.
const RED_WEIGHT = 0.299
const GREEN_WEIGHT = 0.587
const BLUE_WEIGHT = 0.114

/**
 * Cherche la grille d'une page : rendu hors écran en niveaux de gris, puis détection des filets
 * (domaine). Une proposition à valider (ADR-0007) et les filets où aimanter les coins ; la proposition vaut `null` quand rien de convaincant n'est trouvé.
 * Le rendu se fait ici (il faut un canvas) ; le calcul des filets part dans un worker, avec repli sur le fil principal.
 */
export async function proposeGrid(
  handle: PdfDocumentHandle,
  page: number,
  detect: (image: GrayImage) => Promise<PageDetection> = detectInWorker,
): Promise<PageDetection> {
  const size = await handle.pageSize(page)
  const canvas = document.createElement('canvas')
  await handle.render(page, DETECTION_WIDTH_PX / size.width, canvas).done
  const context = canvas.getContext('2d')
  if (!context) return NOTHING
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
  const gray = new Uint8Array(width * height)
  for (let pixel = 0; pixel < gray.length; pixel++) {
    const at = pixel * 4
    gray[pixel] = (data[at] ?? 255) * RED_WEIGHT + (data[at + 1] ?? 255) * GREEN_WEIGHT + (data[at + 2] ?? 255) * BLUE_WEIGHT
  }
  return detect({ width, height, gray })
}
