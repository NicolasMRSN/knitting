import { detectGrid, type GrayImage } from '../domain/pagegrid'

/** Le calcul de la détection (ADR-0007) hors du fil principal : l'image arrive, la proposition repart. */
self.onmessage = (event: MessageEvent<GrayImage>) => {
  self.postMessage(detectGrid(event.data))
}
