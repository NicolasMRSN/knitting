import type { Size } from '../../domain/charts'
import type { Region } from '../../domain/documents'

/** Un rendu en cours : on peut l'annuler (page quittée, zoom changé) sans attendre sa fin. */
export interface PdfRender {
  readonly done: Promise<void>
  cancel(): void
}

/** Un PDF ouvert. Les tailles sont en points PDF (échelle 1). */
export interface PdfDocumentHandle {
  readonly pageCount: number
  pageSize(page: number): Promise<Size>
  /**
   * Dessine la page dans `canvas` à l'échelle donnée (le canvas est redimensionné par le moteur).
   * Avec `region`, seule cette zone de la page est dessinée : le canvas a la taille de la zone.
   */
  render(page: number, scale: number, canvas: HTMLCanvasElement, region?: Region): PdfRender
  destroy(): void
}

/**
 * Moteur de rendu PDF (ADR-0003). L'interface isole pdf.js : l'application et les tests ne le
 * connaissent pas, et il n'est chargé qu'à l'ouverture d'un PDF.
 */
export interface PdfEngine {
  /** Ouvre un PDF. Ne modifie ni ne consomme `data` ; rejette si le fichier n'est pas un PDF lisible. */
  open(data: ArrayBuffer): Promise<PdfDocumentHandle>
}
