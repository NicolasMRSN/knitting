import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pdfjsEngine } from './pdfjsEngine'

/** pdf.js factice : on vérifie l'adaptateur (copie des octets, zone, annulation, libération), pas pdf.js. */
const pdfjs = vi.hoisted(() => {
  class RenderingCancelledException extends Error {}
  const state = {
    workerOptions: {} as { workerSrc?: string },
    loadingDestroy: vi.fn(),
    opened: [] as Uint8Array[],
    pageRender: vi.fn(),
    nextLoad: () => Promise.resolve({}) as Promise<unknown>,
  }
  return { RenderingCancelledException, state }
})

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: pdfjs.state.workerOptions,
  RenderingCancelledException: pdfjs.RenderingCancelledException,
  getDocument: ({ data }: { data: Uint8Array }) => {
    pdfjs.state.opened.push(data)
    return { promise: pdfjs.state.nextLoad(), destroy: pdfjs.state.loadingDestroy }
  },
}))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'worker.js' }))

const { state, RenderingCancelledException } = pdfjs

interface FakeTask {
  promise: Promise<void>
  cancel: () => void
}

/** Un document de 3 pages de 600 × 800 points ; `render` rend la tâche fournie. */
function fakeDocument(makeTask: () => FakeTask) {
  return {
    numPages: 3,
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
      render: (parameters: unknown) => {
        state.pageRender(parameters)
        return makeTask()
      },
    }),
  }
}

const finished = (): FakeTask => ({ promise: Promise.resolve(), cancel: vi.fn() })
const bytes = () => new Uint8Array([1, 2, 3, 4]).buffer

async function openWith(makeTask: () => FakeTask = finished) {
  state.nextLoad = () => Promise.resolve(fakeDocument(makeTask))
  return pdfjsEngine.open(bytes())
}

beforeEach(() => {
  state.opened.length = 0
  state.loadingDestroy.mockReset()
  state.pageRender.mockReset()
})

describe('pdfjsEngine', () => {
  it('ouvre le PDF avec le worker, sur une copie : les octets d’origine restent intacts', async () => {
    const data = bytes()
    state.nextLoad = () => Promise.resolve(fakeDocument(finished))
    await pdfjsEngine.open(data)
    expect(state.workerOptions.workerSrc).toBe('worker.js')
    const given = state.opened[0]
    expect(given).toEqual(new Uint8Array([1, 2, 3, 4]))
    expect(given?.buffer).not.toBe(data)
    expect(data.byteLength).toBe(4)
  })

  it('donne le nombre de pages et la taille d’une page en points', async () => {
    const handle = await openWith()
    expect(handle.pageCount).toBe(3)
    expect(await handle.pageSize(2)).toEqual({ width: 600, height: 800 })
  })

  it('libère le chargement quand le fichier n’est pas un PDF lisible, et rend l’erreur', async () => {
    state.nextLoad = () => Promise.reject(new Error('Invalid PDF structure'))
    await expect(pdfjsEngine.open(bytes())).rejects.toThrow('Invalid PDF structure')
    expect(state.loadingDestroy).toHaveBeenCalledOnce()
  })

  it('libère le document à la fermeture', async () => {
    const handle = await openWith()
    handle.destroy()
    expect(state.loadingDestroy).toHaveBeenCalledOnce()
  })

  it('dessine la page entière : le canvas prend la taille de la page, sans décalage', async () => {
    const handle = await openWith()
    const canvas = document.createElement('canvas')
    await handle.render(1, 2, canvas).done
    expect(canvas.width).toBe(1200)
    expect(canvas.height).toBe(1600)
    expect(state.pageRender).toHaveBeenCalledWith(expect.objectContaining({ canvas, transform: [1, 0, 0, 1, -0, -0] }))
  })

  it('dessine une zone : le canvas n’a que la taille de la zone, décalée à l’origine', async () => {
    const handle = await openWith()
    const canvas = document.createElement('canvas')
    await handle.render(1, 1, canvas, { x: 0.25, y: 0.5, w: 0.5, h: 0.25 }).done
    expect(canvas.width).toBe(300)
    expect(canvas.height).toBe(200)
    expect(state.pageRender).toHaveBeenCalledWith(expect.objectContaining({ transform: [1, 0, 0, 1, -150, -400] }))
  })

  it('ne rend jamais un canvas de taille nulle', async () => {
    const handle = await openWith()
    const canvas = document.createElement('canvas')
    await handle.render(1, 0.001, canvas, { x: 0, y: 0, w: 0.001, h: 0.001 }).done
    expect(canvas.width).toBe(1)
    expect(canvas.height).toBe(1)
  })

  it('annule la tâche en cours, sans erreur pour l’appelant', async () => {
    const cancel = vi.fn()
    let reject: (error: unknown) => void = () => undefined
    const pending = new Promise<void>((_resolve, rejectTask) => {
      reject = rejectTask
    })
    const handle = await openWith(() => ({ promise: pending, cancel: () => (cancel(), reject(new RenderingCancelledException('annulé'))) }))
    const render = handle.render(1, 1, document.createElement('canvas'))
    await vi.waitFor(() => expect(state.pageRender).toHaveBeenCalled())
    render.cancel()
    await expect(render.done).resolves.toBeUndefined()
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('n’avale pas les autres erreurs de rendu', async () => {
    const handle = await openWith(() => ({ promise: Promise.reject(new Error('page corrompue')), cancel: vi.fn() }))
    await expect(handle.render(1, 1, document.createElement('canvas')).done).rejects.toThrow('page corrompue')
  })

  it('ne dessine rien quand on annule avant même le début', async () => {
    const handle = await openWith()
    const canvas = document.createElement('canvas')
    const render = handle.render(1, 1, canvas)
    render.cancel()
    await render.done
    expect(state.pageRender).not.toHaveBeenCalled()
  })

  it('enchaîne les rendus d’un même canvas : le second attend la fin du premier', async () => {
    const order: string[] = []
    let finish: () => void = () => undefined
    const first = new Promise<void>((resolve) => {
      finish = () => (order.push('premier fini'), resolve())
    })
    let call = 0
    const handle = await openWith(() => {
      call += 1
      return call === 1 ? { promise: first, cancel: vi.fn() } : { promise: (order.push('second commencé'), Promise.resolve()), cancel: vi.fn() }
    })
    const canvas = document.createElement('canvas')
    const one = handle.render(1, 1, canvas)
    const two = handle.render(2, 1, canvas)
    await vi.waitFor(() => expect(state.pageRender).toHaveBeenCalledTimes(1))
    expect(order).toEqual([])
    finish()
    await Promise.all([one.done, two.done])
    expect(order).toEqual(['premier fini', 'second commencé'])
  })

  it('un rendu raté ne bloque pas le suivant sur le même canvas', async () => {
    let call = 0
    const handle = await openWith(() => {
      call += 1
      return call === 1 ? { promise: Promise.reject(new Error('raté')), cancel: vi.fn() } : finished()
    })
    const canvas = document.createElement('canvas')
    const one = handle.render(1, 1, canvas)
    const two = handle.render(2, 1, canvas)
    await expect(one.done).rejects.toThrow('raté')
    await expect(two.done).resolves.toBeUndefined()
  })
})
