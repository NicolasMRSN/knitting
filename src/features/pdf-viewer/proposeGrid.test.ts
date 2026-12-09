import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeHandle } from './fakePdfEngine'
import type { PdfDocumentHandle } from './pdfEngine'
import { proposeGrid } from './proposeGrid'

const WIDTH = 400
const HEIGHT = 300

/** Pixels RGBA d'une page blanche avec une grille de 5 × 4 cellules (filets noirs). */
function gridPixels(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255)
  const ink = (x: number, y: number) => data.fill(0, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3)
  for (let i = 0; i <= 5; i++) for (let y = 40; y <= 140; y++) ink(50 + i * 40, y)
  for (let j = 0; j <= 4; j++) for (let x = 50; x <= 250; x++) ink(x, 40 + j * 25)
  return data
}

/** Une page dont le rendu dessine `pixels` dans un canvas de WIDTH × HEIGHT. */
function pageWith(pixels: Uint8ClampedArray | null): PdfDocumentHandle {
  const base = fakeHandle(1)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => (pixels ? { getImageData: () => ({ data: pixels, width: WIDTH, height: HEIGHT }) } : null) as never,
  )
  return {
    ...base,
    render(page, scale, canvas, region) {
      canvas.width = WIDTH
      canvas.height = HEIGHT
      return base.render(page, scale, canvas, region)
    },
  }
}

afterEach(() => vi.restoreAllMocks())

describe('proposeGrid', () => {
  it('rend la page hors écran à une largeur fixe et en propose la grille', async () => {
    const handle = pageWith(gridPixels())
    const found = (await proposeGrid(handle, 1)).proposal
    expect(found).toMatchObject({ columns: 5, rows: 4 })
    expect(found?.box.left).toBeCloseTo(50.5 / WIDTH, 3)
    expect(found?.box.bottom).toBeCloseTo(140.5 / HEIGHT, 3)
  })

  it('ne propose rien d’une page sans grille', async () => {
    expect((await proposeGrid(pageWith(new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255)), 1)).proposal).toBeNull()
  })

  it('ne propose rien quand le navigateur n’offre pas de canvas', async () => {
    expect(await proposeGrid(pageWith(null), 1)).toEqual({ proposal: null, lines: { vertical: [], horizontal: [] } })
  })

  it('laisse remonter l’échec du rendu', async () => {
    const handle = { ...fakeHandle(1), render: () => ({ done: Promise.reject(new Error('rendu')), cancel: vi.fn() }) }
    await expect(proposeGrid(handle, 1)).rejects.toThrow('rendu')
  })
})

describe('proposeGrid — détection injectée', () => {
  it('confie l’image en niveaux de gris à la détection qu’on lui donne', async () => {
    const proposal = { box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }, columns: 3, rows: 2 }
    const detect = vi.fn(async () => ({ proposal, lines: { vertical: [0.1, 0.9], horizontal: [0.1, 0.9] } }))
    const found = await proposeGrid(pageWith(gridPixels()), 1, detect)
    expect(found.proposal).toMatchObject({ columns: 3, rows: 2 })
    expect(found.lines.vertical).toEqual([0.1, 0.9])
    const image = (detect.mock.calls[0] as unknown as [{ width: number; height: number; gray: ArrayLike<number> }])[0]
    expect(image.width).toBe(WIDTH)
    expect(image.height).toBe(HEIGHT)
    expect(image.gray).toHaveLength(WIDTH * HEIGHT)
  })
})
