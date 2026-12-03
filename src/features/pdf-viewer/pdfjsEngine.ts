import type { PdfDocumentHandle, PdfEngine, PdfRender } from './pdfEngine'

/**
 * Adaptateur pdf.js (ADR-0003). Fin à dessein : toute la logique est dans le domaine et les
 * composants, testés avec un faux moteur ; celui-ci est vérifié dans un vrai navigateur.
 * pdf.js et son worker ne sont chargés qu'à l'ouverture du premier PDF.
 */
export const pdfjsEngine: PdfEngine = {
  async open(data): Promise<PdfDocumentHandle> {
    const pdfjs = await import('pdfjs-dist')
    const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
    // pdf.js transfère le tampon à son worker : on lui en donne une copie, `data` reste intact.
    const loading = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) })
    const document = await loading.promise

    // pdf.js refuse deux rendus simultanés sur un même canvas : on enchaîne, l'ancien étant annulé d'abord.
    const queue = new WeakMap<HTMLCanvasElement, Promise<void>>()

    return {
      pageCount: document.numPages,
      async pageSize(number) {
        const { width, height } = (await document.getPage(number)).getViewport({ scale: 1 })
        return { width, height }
      },
      render(number, scale, canvas): PdfRender {
        let cancelled = false
        let cancelTask: (() => void) | undefined
        const previous = queue.get(canvas) ?? Promise.resolve()
        const done = previous.then(async () => {
          if (cancelled) return
          const page = await document.getPage(number)
          if (cancelled) return
          const viewport = page.getViewport({ scale })
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          const task = page.render({ canvas, viewport })
          cancelTask = () => task.cancel()
          try {
            await task.promise
          } catch (error) {
            if (!(error instanceof pdfjs.RenderingCancelledException)) throw error
          }
        })
        queue.set(canvas, done.catch(() => undefined))
        return {
          done,
          cancel() {
            cancelled = true
            cancelTask?.()
          },
        }
      },
      destroy() {
        void loading.destroy()
      },
    }
  },
}
