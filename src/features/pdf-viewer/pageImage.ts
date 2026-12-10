import type { RgbaImage } from '../../domain/pagegrid'
import type { PdfDocumentHandle } from './pdfEngine'

/**
 * Les pixels d'une page rendue hors écran à la largeur donnée (pour la détection de grille et la reconnaissance des cases semblables).
 * `null` quand le navigateur n'offre pas de canvas ; l'échec du rendu remonte.
 */
export async function renderPageImage(handle: PdfDocumentHandle, page: number, widthPx: number): Promise<RgbaImage | null> {
  const size = await handle.pageSize(page)
  const canvas = document.createElement('canvas')
  await handle.render(page, widthPx / size.width, canvas).done
  const context = canvas.getContext('2d')
  if (!context) return null
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
  return { width, height, data }
}
