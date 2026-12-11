import { describe, expect, it } from 'vitest'
import { detectGrid, detectPage, type GrayImage } from './detect'

interface Drawing {
  /** Abscisses des lignes verticales, en pixels. */
  readonly vertical: readonly number[]
  /** Ordonnées des lignes horizontales, en pixels. */
  readonly horizontal: readonly number[]
  /** Épaisseur des lignes, en pixels. */
  readonly thickness?: number
}

/** Page blanche de `width × height` pixels ; les lignes sont noires et traversent tout le cadre qu'elles forment. */
function draw(width: number, height: number, { vertical, horizontal, thickness = 1 }: Drawing): GrayImage {
  const gray = new Uint8Array(width * height).fill(255)
  const [left, right] = [Math.min(...vertical), Math.max(...vertical)]
  const [top, bottom] = [Math.min(...horizontal), Math.max(...horizontal)]
  const ink = (x: number, y: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) gray[y * width + x] = 0
  }
  for (const y of horizontal) for (let t = 0; t < thickness; t++) for (let x = left; x <= right; x++) ink(x, y + t)
  for (const x of vertical) for (let t = 0; t < thickness; t++) for (let y = top; y <= bottom; y++) ink(x + t, y)
  return { width, height, gray }
}

const evenly = (from: number, step: number, count: number): number[] => Array.from({ length: count }, (_, i) => from + i * step)

describe('detectGrid', () => {
  it('trouve le cadre, les colonnes et les rangs d’une grille régulière', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 11), horizontal: evenly(40, 25, 9) })
    const found = detectGrid(image)
    expect(found).toMatchObject({ columns: 10, rows: 8 })
    expect(found?.box.left).toBeCloseTo(50.5 / 400, 3)
    expect(found?.box.right).toBeCloseTo(350.5 / 400, 3)
    expect(found?.box.top).toBeCloseTo(40.5 / 300, 3)
    expect(found?.box.bottom).toBeCloseTo(240.5 / 300, 3)
  })

  it('regroupe les lignes épaisses en une seule', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: evenly(40, 25, 5), thickness: 3 })
    expect(detectGrid(image)).toMatchObject({ columns: 5, rows: 4 })
  })

  it('trouve une grille dont la dernière ligne touche le bord de l’image', () => {
    const image = draw(200, 100, { vertical: evenly(0, 20, 10), horizontal: evenly(10, 20, 5) })
    expect(detectGrid(image)).toMatchObject({ columns: 9, rows: 4 })
  })

  it('garde la plus longue suite de lignes régulièrement espacées et écarte le reste', () => {
    // Un trait isolé (souligné de titre) loin au-dessus d'une vraie grille : il n'est pas à pas régulier.
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: [10, ...evenly(100, 25, 5)] })
    expect(detectGrid(image)).toMatchObject({ columns: 5, rows: 4 })
  })

  it('préfère la suite la plus longue même quand une plus courte la précède', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: [20, 45, 70, 150, 170, 190, 210, 230] })
    expect(detectGrid(image)).toMatchObject({ rows: 4 })
  })

  it('ne propose rien sur une page blanche ou sans grille', () => {
    expect(detectGrid({ width: 100, height: 100, gray: new Uint8Array(100 * 100).fill(255) })).toBeNull()
    const oneLine = draw(100, 100, { vertical: [10, 90], horizontal: [50, 50] })
    expect(detectGrid(oneLine)).toBeNull()
  })

  it('ne propose rien pour deux lignes seulement dans un sens (pas de cellule)', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: [100, 125] })
    expect(detectGrid(image)).toBeNull()
  })

  it('ignore de courts traits, comme le texte ou les symboles', () => {
    const gray = new Uint8Array(400 * 300).fill(255)
    for (const y of [50, 80, 110]) for (let x = 20; x < 40; x++) gray[y * 400 + x] = 0
    expect(detectGrid({ width: 400, height: 300, gray })).toBeNull()
  })

  it('reconnaît une ligne fine et claire, comme un filet de grille anti-crénelé', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: evenly(40, 25, 5) })
    const light = { ...image, gray: Uint8Array.from(image.gray, (value) => (value === 0 ? 170 : value)) }
    expect(detectGrid(light)).toMatchObject({ columns: 5, rows: 4 })
  })
})

describe('detectPage', () => {
  it('rend la proposition et tous les filets trouvés, en fractions de la page', () => {
    const image = draw(400, 300, { vertical: evenly(50, 30, 6), horizontal: evenly(40, 25, 5) })
    const { proposal, lines } = detectPage(image)
    expect(proposal).toEqual(detectGrid(image))
    expect(lines.vertical).toHaveLength(6)
    expect(lines.horizontal).toHaveLength(5)
    expect(lines.vertical[0]).toBeCloseTo(50.5 / 400, 3)
    expect(lines.horizontal[4]).toBeCloseTo(140.5 / 300, 3)
  })

  it('garde aussi les filets qui ne font pas une grille : on peut s’y aimanter', () => {
    // Un seul trait horizontal long : pas de grille, mais un filet où poser un coin.
    const gray = new Uint8Array(200 * 100).fill(255)
    for (let x = 20; x < 180; x++) gray[50 * 200 + x] = 0
    const { proposal, lines } = detectPage({ width: 200, height: 100, gray })
    expect(proposal).toBeNull()
    expect(lines.horizontal).toHaveLength(1)
    expect(lines.horizontal[0]).toBeCloseTo(50.5 / 100, 3)
    expect(lines.vertical).toEqual([])
  })
})

/**
 * Un diagramme tel qu'un vrai patron le dessine (retour QA du 11 déc., « DESSUS DU PIED · 23 colonnes ») : des filets pâles,
 * quelques cases pleines, et des barres pleines sur les bords (colonnes entièrement sombres) qui cachent les filets.
 */
function realChart({ lineGray, bars }: { lineGray: number; bars: readonly (readonly [number, number])[] }): GrayImage {
  const [width, height, left, top, step, rowStep, columns, rows] = [800, 400, 40, 60, 30, 25, 23, 12]
  const gray = new Uint8Array(width * height).fill(255)
  const right = left + columns * step
  const bottom = top + rows * rowStep
  for (let c = 0; c <= columns; c++) for (let y = top; y <= bottom; y++) gray[y * width + left + c * step] = lineGray
  for (let r = 0; r <= rows; r++) for (let x = left; x <= right; x++) gray[(top + r * rowStep) * width + x] = lineGray
  // Une case pleine à l'intérieur : trop courte pour passer pour un filet.
  for (let y = top + 2 * rowStep + 1; y < top + 3 * rowStep; y++) for (let x = left + 8 * step + 1; x < left + 9 * step; x++) gray[y * width + x] = 60
  for (const [first, count] of bars) {
    for (let y = top; y <= bottom; y++) for (let x = left + first * step; x <= left + (first + count) * step; x++) gray[y * width + x] = 60
  }
  return { width, height, gray }
}

describe('detectPage : un vrai diagramme', () => {
  const bars: readonly (readonly [number, number])[] = [
    [0, 1],
    [21, 2],
  ]

  it('compte les colonnes pleines des bords : la grille va jusqu’au bord extérieur des barres sombres', () => {
    const { proposal } = detectPage(realChart({ lineGray: 170, bars }))
    expect(proposal).toMatchObject({ columns: 23, rows: 12 })
    expect(proposal?.box.left).toBeCloseTo(40 / 800, 2)
    expect(proposal?.box.right).toBeCloseTo((40 + 23 * 30) / 800, 2)
    expect(proposal).not.toHaveProperty('columnCuts')
  })

  it('reconnaît des filets très pâles (gris clair, comme sur un diagramme imprimé en rose)', () => {
    const { proposal } = detectPage(realChart({ lineGray: 228, bars }))
    expect(proposal).toMatchObject({ columns: 23, rows: 12 })
  })

  it('garde le même résultat sans barres sombres', () => {
    const { proposal } = detectPage(realChart({ lineGray: 228, bars: [] }))
    expect(proposal).toMatchObject({ columns: 23, rows: 12 })
  })

  it('ne prend pas une page grise pour une grille', () => {
    const page: GrayImage = { width: 200, height: 200, gray: new Uint8Array(200 * 200).fill(238) }
    expect(detectPage(page).proposal).toBeNull()
  })
})

describe('detectPage : filets manquants et lignes réelles', () => {
  const without = (positions: number[], ...gone: number[]) => positions.filter((_, index) => !gone.includes(index))

  it('retrouve une colonne cachée : un filet manquant au milieu ne coupe pas la grille en deux', () => {
    const vertical = evenly(50, 30, 11)
    const image = draw(400, 300, { vertical: without(vertical, 4), horizontal: evenly(40, 25, 9) })
    // draw() étire les lignes entre les extrêmes : le cadre reste le même, une ligne en moins.
    const { proposal } = detectPage(image)
    expect(proposal).toMatchObject({ columns: 10, rows: 8 })
    expect(proposal?.box.left).toBeCloseTo(50.5 / 400, 3)
    expect(proposal?.box.right).toBeCloseTo(350.5 / 400, 3)
    expect(proposal).not.toHaveProperty('columnCuts')
  })

  it('retrouve des rangs cachés, un seul manquant à la fois entre deux filets vus', () => {
    const horizontal = evenly(40, 25, 9)
    const { proposal } = detectPage(draw(400, 300, { vertical: evenly(50, 30, 11), horizontal: without(horizontal, 2, 6) }))
    expect(proposal).toMatchObject({ columns: 10, rows: 8 })
  })

  it('ne comble pas un trou de plusieurs cases : ce n’est plus la même grille', () => {
    const vertical = evenly(50, 30, 11)
    const { proposal } = detectPage(draw(400, 300, { vertical: without(vertical, 3, 4, 5), horizontal: evenly(40, 25, 9) }))
    expect(proposal?.columns).toBeLessThan(10)
  })

  it('suit les filets réels quand ils ne sont pas à intervalles égaux : lignes déplacées dans la proposition', () => {
    const vertical = evenly(50, 30, 11)
    const shifted = vertical.map((x, index) => (index === 5 ? x + 6 : x))
    const { proposal } = detectPage(draw(400, 300, { vertical: shifted, horizontal: evenly(40, 25, 9) }))
    expect(proposal).toMatchObject({ columns: 10, rows: 8 })
    const cuts = proposal?.columnCuts ?? []
    expect(cuts).toHaveLength(9)
    // La sixième ligne (index 5) est à (200 + 6 − 50) / 300 du cadre.
    expect(cuts[4]).toBeCloseTo(156 / 300, 3)
    expect(cuts[0]).toBeCloseTo(0.1, 3)
    expect(proposal).not.toHaveProperty('rowCuts')
  })

  it('même chose pour les rangs : lignes de rangs déplacées', () => {
    const horizontal = evenly(40, 25, 9).map((y, index) => (index === 3 ? y + 4 : y))
    const { proposal } = detectPage(draw(400, 300, { vertical: evenly(50, 30, 11), horizontal }))
    expect(proposal?.rowCuts).toHaveLength(7)
    expect(proposal?.rowCuts?.[2]).toBeCloseTo(79 / 200, 3)
    expect(proposal).not.toHaveProperty('columnCuts')
  })

  it('ne retient pas un écart d’un pixel : une grille ordinaire reste régulière', () => {
    const vertical = evenly(50, 30, 11).map((x, index) => x + (index % 2))
    const { proposal } = detectPage(draw(400, 300, { vertical, horizontal: evenly(40, 25, 9) }))
    expect(proposal).toMatchObject({ columns: 10 })
    expect(proposal).not.toHaveProperty('columnCuts')
  })
})
