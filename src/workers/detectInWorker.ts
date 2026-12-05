import { detectGrid, type GrayImage, type GridProposal } from '../domain/pagegrid'

/** Au-delà, on suppose le worker perdu et on calcule ici : la détection ne doit jamais rester en attente. */
const WORKER_TIMEOUT_MS = 10_000

export type WorkerFactory = () => Worker

const defaultFactory = (): WorkerFactory | null =>
  typeof Worker === 'undefined' ? null : () => new Worker(new URL('./detectGrid.worker.ts', import.meta.url), { type: 'module' })

/**
 * La détection de grille dans un worker (ADR-0007), sans bloquer l'écran sur une grande page. Tout
 * ce qui peut mal tourner (pas de worker, création refusée, erreur, silence) retombe sur le même calcul
 * sur le fil principal : le résultat est identique, seule la fluidité change.
 */
export function detectInWorker(image: GrayImage, createWorker: WorkerFactory | null = defaultFactory()): Promise<GridProposal | null> {
  if (!createWorker) return Promise.resolve(detectGrid(image))
  const message: GrayImage = image.gray instanceof Uint8Array ? image : { ...image, gray: Uint8Array.from(image.gray) }
  return new Promise((resolve) => {
    let worker: Worker
    try {
      worker = createWorker()
    } catch {
      resolve(detectGrid(image))
      return
    }
    const finish = (result: () => GridProposal | null) => {
      clearTimeout(timer)
      worker.terminate()
      resolve(result())
    }
    const timer = setTimeout(() => finish(() => detectGrid(image)), WORKER_TIMEOUT_MS)
    worker.onmessage = (event: MessageEvent<GridProposal | null>) => finish(() => event.data)
    worker.onerror = () => finish(() => detectGrid(image))
    worker.postMessage(message)
  })
}
