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
