import { describe, expect, it } from 'vitest'
import {
  INK_COLORS,
  MAX_STROKE_POINTS,
  createStroke,
  lastStroke,
  localToPagePoint,
  nextInkSize,
  strokeAt,
  strokeZone,
  strokePathData,
  strokeWidth,
  type Stroke,
} from './ink'

const PAGE = { width: 600, height: 800 }
const base = {
  id: 's1',
  documentId: 'd1',
  page: 2,
  kind: 'pen' as const,
  size: 'medium' as const,
  color: INK_COLORS[1],
  points: [
    { x: 0.1, y: 0.1 },
    { x: 0.5, y: 0.5 },
  ],
  now: 1000,
}

const make = (over: Partial<Stroke> = {}): Stroke => ({
  ...createStroke(base),
  ...over,
})

describe('createStroke', () => {
  it('crée un trait normalisé, daté, sans toucher aux points d’origine', () => {
    const stroke = createStroke(base)
    expect(stroke).toEqual({
      id: 's1',
      documentId: 'd1',
      page: 2,
      kind: 'pen',
      size: 'medium',
      color: INK_COLORS[1],
      points: base.points,
      zone: 'notes',
      createdAt: 1000,
    })
    expect(stroke.points).not.toBe(base.points)
  })

  it('garde la zone où il a été tracé : la fenêtre de la grille ou les notes', () => {
    expect(createStroke({ ...base, zone: 'zone' }).zone).toBe('zone')
    expect(createStroke({ ...base, zone: 'notes' }).zone).toBe('notes')
  })

  it('garde la grille sur laquelle il a été tracé, et n’en invente pas une', () => {
    expect(createStroke({ ...base, zone: 'zone', gridId: 'g1' }).gridId).toBe('g1')
    expect('gridId' in createStroke({ ...base, zone: 'zone' })).toBe(false)
  })

  it('ramène dans la page un doigt qui a glissé hors du PDF', () => {
    const { points } = createStroke({ ...base, points: [{ x: -0.2, y: 0.3 }, { x: 1.4, y: 1.2 }] })
    expect(points).toEqual([
      { x: 0, y: 0.3 },
      { x: 1, y: 1 },
    ])
  })

  it('garde un simple appui : un point fait un point sur la page', () => {
    expect(createStroke({ ...base, points: [{ x: 0.5, y: 0.5 }] }).points).toHaveLength(1)
  })

  it('élague les points quasi confondus sans perdre le début ni la fin', () => {
    const noisy = [
      { x: 0.2, y: 0.2 },
      { x: 0.2001, y: 0.2 },
      { x: 0.2002, y: 0.2001 },
      { x: 0.6, y: 0.6 },
      { x: 0.6001, y: 0.6 },
    ]
    const { points } = createStroke({ ...base, points: noisy })
    expect(points[0]).toEqual({ x: 0.2, y: 0.2 })
    expect(points.at(-1)).toEqual({ x: 0.6001, y: 0.6 })
    expect(points.length).toBeLessThan(noisy.length)
  })

  it('plafonne le nombre de points d’un trait interminable, fin comprise', () => {
    const many = Array.from({ length: MAX_STROKE_POINTS * 3 }, (_, index) => ({
      x: (index % 1000) / 1000,
      y: Math.floor(index / 1000) / 10,
    }))
    const { points } = createStroke({ ...base, points: many })
    expect(points.length).toBeLessThanOrEqual(MAX_STROKE_POINTS)
    expect(points.at(-1)).toEqual(many.at(-1))
  })

  it.each([
    ['un identifiant vide', { id: '' }],
    ['un document vide', { documentId: '' }],
    ['une page à 0', { page: 0 }],
    ['une page décimale', { page: 1.5 }],
    ['aucun point', { points: [] }],
    ['un point non numérique', { points: [{ x: Number.NaN, y: 0 }] }],
    ['une couleur hors palette', { color: '#123456' }],
  ])('refuse %s', (_label, over) => {
    expect(() => createStroke({ ...base, ...over })).toThrow(RangeError)
  })
})

describe('createStroke — un doigt qui tremble', () => {
  it('garde un seul point quand le doigt n’a presque pas bougé', () => {
    const stroke = createStroke({ ...base, points: [{ x: 0.5, y: 0.5 }, { x: 0.50001, y: 0.5 }] })
    expect(stroke.points).toEqual([{ x: 0.5, y: 0.5 }])
  })
})

describe('strokeWidth', () => {
  it('le surligneur est plus large que le stylo, et la taille grossit le trait', () => {
    expect(strokeWidth('pen', 'fine')).toBeLessThan(strokeWidth('pen', 'medium'))
    expect(strokeWidth('pen', 'medium')).toBeLessThan(strokeWidth('pen', 'thick'))
    expect(strokeWidth('highlighter', 'fine')).toBeGreaterThan(strokeWidth('pen', 'thick'))
  })
})

describe('strokePathData', () => {
  it('trace les segments aux coordonnées de la page en points', () => {
    expect(strokePathData(make(), PAGE)).toBe('M60 80 L300 400')
  })

  it('dessine un appui comme un point (segment minuscule, bout arrondi)', () => {
    const dot = make({ points: [{ x: 0.5, y: 0.5 }] })
    expect(strokePathData(dot, PAGE)).toBe('M300 400 L300.01 400')
  })

  it('ne trace rien pour un trait sans point', () => {
    expect(strokePathData({ points: [] }, PAGE)).toBe('')
  })
})

describe('lastStroke', () => {
  const a = make({ id: 'a', page: 1, createdAt: 1 })
  const b = make({ id: 'b', page: 2, createdAt: 2 })
  const c = make({ id: 'c', page: 1, createdAt: 3 })

  it('rend le dernier trait tracé sur la page, quel que soit l’ordre de la liste', () => {
    expect(lastStroke([c, a, b], 1)?.id).toBe('c')
    expect(lastStroke([a, b, c], 2)?.id).toBe('b')
  })

  it('ne trouve rien sur une page vierge', () => {
    expect(lastStroke([a, b, c], 3)).toBeUndefined()
    expect(lastStroke([], 1)).toBeUndefined()
  })
})

describe('strokeAt (gomme)', () => {
  const diagonal = make({ id: 'diag', page: 2, createdAt: 1 })
  const over = make({ id: 'over', page: 2, createdAt: 2, points: [{ x: 0.3, y: 0.3 }, { x: 0.31, y: 0.31 }] })

  it('trouve le trait touché, d’un doigt un peu approximatif', () => {
    // Le point (0.3, 0.32) est à ~4 pt de la diagonale : touché avec un rayon de 12 pt.
    expect(strokeAt([diagonal], 2, { x: 0.3, y: 0.32 }, 12, PAGE)?.id).toBe('diag')
  })

  it('ne touche rien trop loin du trait', () => {
    expect(strokeAt([diagonal], 2, { x: 0.9, y: 0.1 }, 12, PAGE)).toBeUndefined()
  })

  it('préfère le trait du dessus quand ils se superposent', () => {
    expect(strokeAt([diagonal, over], 2, { x: 0.3, y: 0.3 }, 12, PAGE)?.id).toBe('over')
    expect(strokeAt([over, diagonal], 2, { x: 0.3, y: 0.3 }, 12, PAGE)?.id).toBe('over')
  })

  it('ignore les traits des autres pages', () => {
    expect(strokeAt([diagonal], 1, { x: 0.3, y: 0.3 }, 12, PAGE)).toBeUndefined()
  })

  it('à date égale, le trait ajouté en dernier est celui du dessus', () => {
    const first = make({ id: 'first', page: 2, createdAt: 5 })
    const second = make({ id: 'second', page: 2, createdAt: 5 })
    expect(strokeAt([first, second], 2, { x: 0.3, y: 0.3 }, 12, PAGE)?.id).toBe('second')
  })

  it('supporte un trait dont tous les points sont confondus et un trait vide', () => {
    const still = make({ id: 'still', page: 2, points: [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }] })
    const empty = make({ id: 'empty', page: 2, createdAt: 2000, points: [] })
    expect(strokeAt([still, empty], 2, { x: 0.505, y: 0.5 }, 12, PAGE)?.id).toBe('still')
  })

  it('touche aussi un simple point', () => {
    const dot = make({ id: 'dot', page: 2, points: [{ x: 0.5, y: 0.5 }] })
    expect(strokeAt([dot], 2, { x: 0.505, y: 0.5 }, 12, PAGE)?.id).toBe('dot')
  })
})

describe('localToPagePoint (doigt → point de la page)', () => {
  // Page de 600×800 pt vue à l'échelle 0,5, décalée de (20, 40) px dans le conteneur.
  const view = { scale: 0.5, x: 20, y: 40 }
  const full = { x: 0, y: 0, w: 1, h: 1 }

  it('convertit un point du conteneur en fractions de la page', () => {
    // (20,40) est le coin haut-gauche de la page ; (320, 440) en est le coin bas-droit (600*0.5=300 ; 800*0.5=400).
    expect(localToPagePoint({ x: 20, y: 40 }, view, full, PAGE)).toEqual({ x: 0, y: 0 })
    expect(localToPagePoint({ x: 320, y: 440 }, view, full, PAGE)).toEqual({ x: 1, y: 1 })
    expect(localToPagePoint({ x: 170, y: 240 }, view, full, PAGE)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('tient compte de la zone d’une capture : le point reste exprimé par rapport à la page', () => {
    // La capture montre la moitié droite de la page : son coin haut-gauche est à x = 0,5 de la page.
    const right = { x: 0.5, y: 0, w: 0.5, h: 1 }
    expect(localToPagePoint({ x: 20, y: 40 }, view, right, PAGE)).toEqual({ x: 0.5, y: 0 })
    // La capture mesure 300 pt de large (la moitié de la page), soit 150 px à l'échelle 0,5.
    expect(localToPagePoint({ x: 95, y: 240 }, view, right, PAGE)).toEqual({ x: 0.75, y: 0.5 })
    expect(localToPagePoint({ x: 170, y: 240 }, view, right, PAGE)).toEqual({ x: 1, y: 0.5 })
  })

  it('peut sortir de la page : c’est createStroke qui ramène dans [0, 1]', () => {
    expect(localToPagePoint({ x: 0, y: 0 }, view, full, PAGE).x).toBeLessThan(0)
  })
})

describe('nextInkSize', () => {
  it('passe de fin à moyen à épais, puis revient à fin', () => {
    expect(nextInkSize('fine')).toBe('medium')
    expect(nextInkSize('medium')).toBe('thick')
    expect(nextInkSize('thick')).toBe('fine')
  })
})

describe('strokeZone', () => {
  it('un trait d’avant les zones est rattaché aux notes', () => {
    const legacy: Stroke = { ...createStroke(base) }
    delete (legacy as { zone?: unknown }).zone
    expect(strokeZone(legacy)).toBe('notes')
    expect(strokeZone(createStroke({ ...base, zone: 'zone' }))).toBe('zone')
  })
})
