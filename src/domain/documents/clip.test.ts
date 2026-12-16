import { describe, expect, it } from 'vitest'
import {
  FULL_PAGE,
  MIN_REGION_SPAN,
  createClip,
  nextClipName,
  panToInclude,
  regionFrame,
  renameClip,
  visibleRegion,
  type Clip,
} from './clip'

const PAGE = { width: 600, height: 800 }
const VIEWPORT = { width: 300, height: 200 }

const clip = (overrides: Partial<Clip> = {}): Clip => ({
  id: 'c1',
  documentId: 'd1',
  name: 'Torsades',
  page: 2,
  region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
  createdAt: 1000,
  ...overrides,
})

describe('createClip', () => {
  const base = { id: 'c1', documentId: 'd1', page: 2, region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, existing: [] as readonly Clip[], now: 1000 }

  it('crée une capture avec le nom donné, sans espaces autour', () => {
    expect(createClip({ ...base, name: '  Torsades LT/RT ' })).toEqual({
      id: 'c1',
      documentId: 'd1',
      name: 'Torsades LT/RT',
      page: 2,
      region: base.region,
      createdAt: 1000,
    })
  })

  it('tronque un nom trop long', () => {
    expect(createClip({ ...base, name: 'x'.repeat(80) }).name).toHaveLength(30)
  })

  it('donne un nom par défaut quand il est vide', () => {
    expect(createClip({ ...base, name: '   ' }).name).toBe('Note 1')
    expect(createClip({ ...base, name: '', existing: [clip({ name: 'Note 1' })] }).name).toBe('Note 2')
  })

  it.each([
    ['identifiant vide', { id: '' }],
    ['document vide', { documentId: '' }],
    ['page 0', { page: 0 }],
    ['page décimale', { page: 1.5 }],
    ['zone sortant de la page à droite', { region: { x: 0.8, y: 0, w: 0.5, h: 0.5 } }],
    ['zone sortant de la page en bas', { region: { x: 0, y: 0.9, w: 0.5, h: 0.5 } }],
    ['zone à coordonnée négative', { region: { x: -0.1, y: 0, w: 0.5, h: 0.5 } }],
    ['zone trop étroite', { region: { x: 0, y: 0, w: MIN_REGION_SPAN / 2, h: 0.5 } }],
    ['zone trop basse', { region: { x: 0, y: 0, w: 0.5, h: MIN_REGION_SPAN / 2 } }],
    ['zone non finie', { region: { x: 0, y: 0, w: Number.NaN, h: 0.5 } }],
  ])('refuse : %s', (_label, change) => {
    expect(() => createClip({ ...base, name: 'a', ...change })).toThrow(RangeError)
  })

  it('accepte la page entière', () => {
    expect(createClip({ ...base, name: 'a', region: FULL_PAGE }).region).toEqual(FULL_PAGE)
  })
})

describe('nextClipName', () => {
  it('commence à « Note 1 »', () => {
    expect(nextClipName([])).toBe('Note 1')
  })

  it('saute les numéros déjà pris, même après une suppression', () => {
    const taken = [clip({ id: 'a', name: 'Note 1' }), clip({ id: 'b', name: 'Note 3' })]
    expect(nextClipName(taken)).toBe('Note 2')
    expect(nextClipName([...taken, clip({ id: 'c', name: 'Note 2' })])).toBe('Note 4')
  })
})

describe('renameClip', () => {
  it('renvoie une copie renommée sans toucher à la zone', () => {
    const original = clip()
    const renamed = renameClip(original, '  Montage  ')
    expect(renamed).toEqual({ ...original, name: 'Montage' })
    expect(renamed).not.toBe(original)
  })

  it('garde l’ancien nom quand le nouveau est vide', () => {
    expect(renameClip(clip(), '   ').name).toBe('Torsades')
  })

  it('tronque un nom trop long', () => {
    expect(renameClip(clip(), 'y'.repeat(50)).name).toHaveLength(30)
  })
})

describe('regionFrame', () => {
  it('prend la taille de la zone en points comme contenu', () => {
    const frame = regionFrame(PAGE, { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, VIEWPORT)
    expect(frame.geometry).toEqual({ cols: 1, rows: 1, cellWidth: 300, cellHeight: 200 })
    expect(frame.viewport).toEqual(VIEWPORT)
  })

  it('vaut la page entière pour FULL_PAGE', () => {
    expect(regionFrame(PAGE, FULL_PAGE, VIEWPORT).geometry).toMatchObject({ cellWidth: 600, cellHeight: 800 })
  })
})

describe('visibleRegion', () => {
  const frame = (content: { width: number; height: number }) => ({
    geometry: { cols: 1, rows: 1, cellWidth: content.width, cellHeight: content.height },
    viewport: VIEWPORT,
  })

  it('rend la zone de la page affichée à l’écran, en coordonnées normalisées', () => {
    // Page 600×800 vue à l'échelle 1, décalée de (-100, -200) : on voit x 100..400, y 200..400.
    const region = visibleRegion(frame(PAGE), { scale: 1, x: -100, y: -200 }, FULL_PAGE)
    expect(region.x).toBeCloseTo(100 / 600)
    expect(region.y).toBeCloseTo(200 / 800)
    expect(region.w).toBeCloseTo(300 / 600)
    expect(region.h).toBeCloseTo(200 / 800)
  })

  it('tient compte du zoom', () => {
    const region = visibleRegion(frame(PAGE), { scale: 2, x: 0, y: 0 }, FULL_PAGE)
    expect(region).toEqual({ x: 0, y: 0, w: 150 / 600, h: 100 / 800 })
  })

  it('se limite à la page quand elle est plus petite que le conteneur', () => {
    const region = visibleRegion(frame({ width: 100, height: 50 }), { scale: 1, x: 20, y: 10 }, FULL_PAGE)
    expect(region).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })

  it('se limite au bord de la page quand on dépasse', () => {
    // Vue décalée au-delà du bord droit/bas : seule la partie de page visible compte.
    const region = visibleRegion(frame(PAGE), { scale: 1, x: -450, y: -700 }, FULL_PAGE)
    expect(region.x).toBeCloseTo(450 / 600)
    expect(region.w).toBeCloseTo(150 / 600)
    expect(region.y).toBeCloseTo(700 / 800)
    expect(region.h).toBeCloseTo(100 / 800)
  })

  it('se rapporte à la page quand on regarde déjà une capture', () => {
    const parent = { x: 0.5, y: 0.5, w: 0.4, h: 0.4 }
    // Contenu = 240×320 points ; le conteneur 300×200 en voit toute la largeur et 200 de la hauteur.
    const region = visibleRegion(frame({ width: 240, height: 320 }), { scale: 1, x: 0, y: 0 }, parent)
    expect(region.x).toBeCloseTo(0.5)
    expect(region.w).toBeCloseTo(0.4)
    expect(region.y).toBeCloseTo(0.5)
    expect(region.h).toBeCloseTo(0.4 * (200 / 320))
  })

  it('ne descend jamais sous la taille minimale et reste dans la page', () => {
    const region = visibleRegion(frame(PAGE), { scale: 1, x: -599.9, y: -799.9 }, FULL_PAGE)
    expect(region.w).toBeGreaterThanOrEqual(MIN_REGION_SPAN)
    expect(region.h).toBeGreaterThanOrEqual(MIN_REGION_SPAN)
    expect(region.x + region.w).toBeLessThanOrEqual(1 + 1e-9)
    expect(region.y + region.h).toBeLessThanOrEqual(1 + 1e-9)
  })

  it('donne une zone que createClip accepte', () => {
    const region = visibleRegion(frame(PAGE), { scale: 1.3, x: -77, y: -123 }, FULL_PAGE)
    expect(() => createClip({ id: 'c', documentId: 'd', name: 'a', page: 1, region, existing: [], now: 1 })).not.toThrow()
  })
})

describe('panToInclude', () => {
  const viewport = { width: 300, height: 200 }
  const full = regionFrame(PAGE, FULL_PAGE, viewport)
  // Zoom ×2 calé en haut à gauche : on voit les 150 × 100 premiers points de la page.
  const zoomed = { scale: 2, x: 0, y: 0 }

  it('ne bouge pas quand le point est déjà visible', () => {
    expect(panToInclude(full, zoomed, FULL_PAGE, PAGE, { x: 0.1, y: 0.1 }, 20)).toEqual(zoomed)
  })

  it('fait glisser la vue vers la droite et le bas quand le point en sort', () => {
    // Point à (420, 400) sur la page : à l'écran (840, 800), loin hors du conteneur.
    const view = panToInclude(full, zoomed, FULL_PAGE, PAGE, { x: 0.7, y: 0.5 }, 20)
    expect(view.scale).toBe(2)
    expect(0.7 * 600 * 2 + view.x).toBe(300 - 20)
    expect(0.5 * 800 * 2 + view.y).toBe(200 - 20)
  })

  it('sans abscisse (colonne masquée) : ne suit que la hauteur, sans glisser de côté', () => {
    const view = panToInclude(full, zoomed, FULL_PAGE, PAGE, { y: 0.5 }, 20)
    expect(view.x).toBe(zoomed.x)
    expect(0.5 * 800 * 2 + view.y).toBe(200 - 20)
  })

  it('revient en arrière quand le point est du côté de l’origine', () => {
    const view = panToInclude(full, { scale: 2, x: -600, y: -600 }, FULL_PAGE, PAGE, { x: 0.1, y: 0.1 }, 20)
    expect(0.1 * 600 * 2 + view.x).toBe(20)
    expect(0.1 * 800 * 2 + view.y).toBe(20)
  })

  it('tient compte de la zone affichée (capture) et ne sort jamais de l’image', () => {
    const region = { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
    const frame = regionFrame(PAGE, region, viewport)
    const view = panToInclude(frame, { scale: 1, x: 0, y: 0 }, region, PAGE, { x: 0.99, y: 0.99 }, 20)
    expect(view.x).toBeLessThanOrEqual(0)
    expect(view.y).toBeLessThanOrEqual(0)
    expect(view.x).toBeGreaterThanOrEqual(300 - 300)
  })
})
