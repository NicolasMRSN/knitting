import { describe, expect, it } from 'vitest'
import { cellSignatures, DEFAULT_TOLERANCE, similarCells, type RgbaImage } from './similar'
import { markKey, type GridProposal } from './pagegrid'

const CELL = 20
const COLUMNS = 8
const ROWS = 5
// Page de 200 × 120 px ; la grille occupe de (20, 10) à (180, 110) : cases de 20 px, colonne 1 à droite, rang 1 en bas.
const WIDTH = 200
const HEIGHT = 120
const grid: GridProposal = { box: { left: 20 / WIDTH, top: 10 / HEIGHT, right: 180 / WIDTH, bottom: 110 / HEIGHT }, columns: COLUMNS, rows: ROWS }

type Rgb = readonly [number, number, number]
type Painter = (image: Uint8ClampedArray, x0: number, y0: number) => void

const set = (image: Uint8ClampedArray, x: number, y: number, [r, g, b]: Rgb) => {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return
  const at = (y * WIDTH + x) * 4
  image[at] = r
  image[at + 1] = g
  image[at + 2] = b
  image[at + 3] = 255
}
const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [20, 20, 20]
const RED: Rgb = [139, 26, 43]
const PINK: Rgb = [248, 220, 224]

const fill = (color: Rgb): Painter => (image, x0, y0) => {
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) set(image, x0 + x, y0 + y, color)
}
/** Un symbole : un trait en diagonale (✕) ou un point (·), sur fond blanc, avec un décalage d'un pixel pour le « bruit ». */
const cross = (dx = 0): Painter => (image, x0, y0) => {
  fill(WHITE)(image, x0, y0)
  for (let i = 3; i < CELL - 3; i++) {
    set(image, x0 + i + dx, y0 + i, BLACK)
    set(image, x0 + i + dx, y0 + CELL - 1 - i, BLACK)
  }
}
const dot: Painter = (image, x0, y0) => {
  fill(WHITE)(image, x0, y0)
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) set(image, x0 + x, y0 + y, BLACK)
}

/** Dessine la page : `cells[row][column]` (rang 1 en bas, colonne 1 à droite) ; les cases non dites sont blanches. */
function page(cells: Record<string, Painter>): RgbaImage {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255)
  for (let row = 1; row <= ROWS; row++) {
    for (let column = 1; column <= COLUMNS; column++) {
      const x0 = 20 + (COLUMNS - column) * CELL
      const y0 = 10 + (ROWS - row) * CELL
      ;(cells[markKey(row, column)] ?? fill(WHITE))(data, x0, y0)
    }
  }
  return { width: WIDTH, height: HEIGHT, data }
}

describe('cellSignatures', () => {
  it('donne une signature à chaque case de la grille', () => {
    const signatures = cellSignatures(page({}), grid)
    expect(signatures.size).toBe(COLUMNS * ROWS)
    expect(signatures.get('1,1')?.color[0]).toBeCloseTo(255, 0)
  })

  it('lit la couleur moyenne d’une case pleine', () => {
    const signatures = cellSignatures(page({ '2,3': fill(RED) }), grid)
    expect(signatures.get('2,3')?.color).toEqual([139, 26, 43])
  })

  it('reste dans la page quand le cadre en sort ou que les cases sont minuscules', () => {
    const tiny = cellSignatures({ width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4).fill(200) }, { box: { left: 0, top: 0, right: 1, bottom: 1 }, columns: 20, rows: 20 })
    expect(tiny.size).toBe(400)
    expect(tiny.get('1,1')?.color[0]).toBe(200)
  })
})

describe('similarCells', () => {
  const marks = {
    '1,1': cross(),
    '2,4': cross(1),
    '4,7': cross(),
    '3,2': dot,
    '5,5': dot,
    '1,8': fill(RED),
    '3,3': fill(RED),
    '5,1': fill([150, 40, 50]),
    '4,4': fill(PINK),
  }
  const signatures = cellSignatures(page(marks), grid)

  it('la case choisie est toujours dans le résultat', () => {
    expect(similarCells(signatures, '1,1', 0)).toContain('1,1')
  })

  it('un symbole retrouve le même symbole (même décalé d’un pixel), pas un autre symbole ni une case vide', () => {
    const found = similarCells(signatures, '1,1', DEFAULT_TOLERANCE)
    expect(found).toEqual(expect.arrayContaining(['1,1', '2,4', '4,7']))
    expect(found).not.toContain('3,2')
    expect(found).not.toContain('2,2')
    expect(found).not.toContain('1,8')
  })

  it('un point retrouve les points, pas les croix', () => {
    const found = similarCells(signatures, '3,2', DEFAULT_TOLERANCE)
    expect(found).toEqual(expect.arrayContaining(['3,2', '5,5']))
    expect(found).not.toContain('1,1')
  })

  it('une case pleine retrouve les cases de la même couleur (ou presque), pas les cases claires', () => {
    const found = similarCells(signatures, '1,8', DEFAULT_TOLERANCE)
    expect(found).toEqual(expect.arrayContaining(['1,8', '3,3', '5,1']))
    expect(found).not.toContain('4,4')
    expect(found).not.toContain('2,2')
  })

  it('une case vide retrouve les cases vides, pas celles qui portent un symbole', () => {
    const found = similarCells(signatures, '2,2', DEFAULT_TOLERANCE)
    expect(found).toContain('5,3')
    expect(found).not.toContain('1,1')
    expect(found).not.toContain('3,2')
  })

  it('plus la tolérance est large, plus on trouve de cases', () => {
    const strict = similarCells(signatures, '1,8', 0)
    const wide = similarCells(signatures, '1,8', 1)
    expect(wide.length).toBeGreaterThan(strict.length)
    expect(strict).toContain('1,8')
    expect(strict).not.toContain('5,1')
  })

  it('rend les cases dans l’ordre du rang 1 à droite (rang puis colonne), et rien pour une case inconnue', () => {
    const found = similarCells(signatures, '1,1', DEFAULT_TOLERANCE)
    const order = (key: string) => {
      const [row = 0, column = 0] = key.split(',').map(Number)
      return row * 1000 + column
    }
    expect(found).toEqual([...found].sort((a, b) => order(a) - order(b)))
    expect(similarCells(signatures, '99,99', DEFAULT_TOLERANCE)).toEqual([])
  })

  it('borne la tolérance entre 0 et 1', () => {
    expect(similarCells(signatures, '1,1', -3)).toEqual(similarCells(signatures, '1,1', 0))
    expect(similarCells(signatures, '1,1', 9)).toEqual(similarCells(signatures, '1,1', 1))
  })
})
