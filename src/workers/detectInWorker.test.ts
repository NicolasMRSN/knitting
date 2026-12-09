import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectPage, type GrayImage } from '../domain/pagegrid'
import { detectInWorker } from './detectInWorker'

const WIDTH = 120
const HEIGHT = 90

/** Une page blanche avec une grille de 4 × 3 cellules (filets noirs). */
function gridImage(): GrayImage {
  const gray = new Uint8Array(WIDTH * HEIGHT).fill(255)
  for (let i = 0; i <= 4; i++) for (let y = 10; y <= 70; y++) gray[y * WIDTH + 20 + i * 20] = 0
  for (let j = 0; j <= 3; j++) for (let x = 20; x <= 100; x++) gray[(10 + j * 20) * WIDTH + x] = 0
  return { width: WIDTH, height: HEIGHT, gray }
}

class FakeWorker {
  static last: FakeWorker | undefined
  readonly posted: unknown[] = []
  terminated = false
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  constructor(readonly behaviour: 'answer' | 'fail' | 'silent') {
    FakeWorker.last = this
  }
  postMessage(message: unknown) {
    this.posted.push(message)
    if (this.behaviour === 'answer') queueMicrotask(() => this.onmessage?.({ data: { proposal: { box: { left: 0, top: 0, right: 1, bottom: 1 }, columns: 4, rows: 3 }, lines: { vertical: [], horizontal: [] } } } as MessageEvent))
    if (this.behaviour === 'fail') queueMicrotask(() => this.onerror?.({} as ErrorEvent))
  }
  terminate() {
    this.terminated = true
  }
}

const factory = (behaviour: 'answer' | 'fail' | 'silent') => () => new FakeWorker(behaviour) as unknown as Worker

beforeEach(() => {
  FakeWorker.last = undefined
})

afterEach(() => vi.useRealTimers())

describe('detectInWorker', () => {
  it('envoie l’image au worker, rend sa proposition et le libère', async () => {
    const image = gridImage()
    const result = await detectInWorker(image, factory('answer'))
    expect(result.proposal).toMatchObject({ columns: 4, rows: 3 })
    expect(FakeWorker.last?.posted).toEqual([image])
    expect(FakeWorker.last?.terminated).toBe(true)
  })

  it('ne ferme pas la porte à une réponse « rien trouvé »', async () => {
    const worker = () => {
      const created = new FakeWorker('silent')
      created.postMessage = () => queueMicrotask(() => created.onmessage?.({ data: { proposal: null, lines: { vertical: [], horizontal: [] } } } as MessageEvent))
      return created as unknown as Worker
    }
    expect((await detectInWorker(gridImage(), worker)).proposal).toBeNull()
  })

  it('retombe sur le fil principal quand le worker échoue : la détection n’est jamais perdue', async () => {
    const image = gridImage()
    const result = await detectInWorker(image, factory('fail'))
    expect(result).toEqual(detectPage(image))
    expect(result.proposal).toMatchObject({ columns: 4, rows: 3 })
    expect(FakeWorker.last?.terminated).toBe(true)
  })

  it('retombe sur le fil principal quand le worker ne peut pas être créé', async () => {
    const image = gridImage()
    const result = await detectInWorker(image, () => {
      throw new Error('worker interdit')
    })
    expect(result).toEqual(detectPage(image))
  })

  it('retombe sur le fil principal sans worker du tout', async () => {
    const image = gridImage()
    expect(await detectInWorker(image, null)).toEqual(detectPage(image))
  })

  it('retombe sur le fil principal quand le worker ne répond pas à temps', async () => {
    vi.useFakeTimers()
    const image = gridImage()
    const pending = detectInWorker(image, factory('silent'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await pending).toEqual(detectPage(image))
    expect(FakeWorker.last?.terminated).toBe(true)
  })

  it('copie une image qui n’est pas un tableau d’octets avant de l’envoyer', async () => {
    const plain: GrayImage = { width: 2, height: 1, gray: [0, 255] }
    await detectInWorker(plain, factory('answer'))
    const sent = FakeWorker.last?.posted[0] as GrayImage
    expect(sent.gray).toBeInstanceOf(Uint8Array)
    expect(Array.from(sent.gray)).toEqual([0, 255])
  })
})
