import { describe, expect, it } from 'vitest'
import {
  cellAt,
  columnAtX,
  snapToLines,
  clampCount,
  clearMarks,
  columnBand,
  createPageGrid,
  cursorAt,
  cursorX,
  customMarkColors,
  parseMarkColor,
  gridRegion,
  gridRow,
  GRID_MARGIN,
  inRegion,
  markedRow,
  nextGridName,
  markRuns,
  MARK_COLORS,
  paintMarks,
  MAX_GRID_SIDE,
  MIN_BOX_SIDE,
  moveCorner,
  pruneMarks,
  rowBand,
  toggleMark,
} from './pagegrid'

const box = { left: 0.2, top: 0.2, right: 0.8, bottom: 0.6 }
const [orange, green] = MARK_COLORS
const base = { id: 'g1', name: 'Grille 1', documentId: 'd1', page: 4, box, columns: 10, rows: 8 }
const grid = createPageGrid(base)

describe('createPageGrid', () => {
  it('garde ce qu’on lui donne quand c’est valide', () => {
    expect(grid).toEqual({ id: 'g1', name: 'Grille 1', documentId: 'd1', page: 4, box, columns: 10, rows: 8, done: 0 })
  })

  it('range le nom (espaces) et donne un nom par défaut', () => {
    expect(createPageGrid({ ...base, name: '  Talon  ' }).name).toBe('Talon')
    expect(createPageGrid({ ...base, name: '   ' }).name).toBe('Grille')
  })

  it('garde les rangs déjà tricotés, le groupe et des cases colorées valides', () => {
    const made = createPageGrid({ ...base, done: 13, link: '1', marks: { '2,3': orange as string } })
    expect(made).toMatchObject({ done: 13, link: '1', marks: { '2,3': orange } })
  })

  it.each([
    ['sans identifiant', { id: '' }],
    ['des rangs tricotés négatifs', { done: -1 }],
    ['des rangs tricotés décimaux', { done: 1.5 }],
    ['case colorée hors grille', { marks: { '9,1': orange as string } }],
    ['case colorée mal écrite', { marks: { 'a,b': orange as string } }],
    ['couleur hors palette', { marks: { '1,1': 'url(http://x)' } }],
    ['sans PDF', { documentId: '' }],
    ['page 0', { page: 0 }],
    ['page décimale', { page: 1.5 }],
    ['zéro colonne', { columns: 0 }],
    ['trop de rangs', { rows: MAX_GRID_SIDE + 1 }],
    ['rangs décimaux', { rows: 2.5 }],
    ['cadre hors de la page (gauche)', { box: { ...box, left: -0.1 } }],
    ['cadre hors de la page (bas)', { box: { ...box, bottom: 1.2 } }],
    ['cadre trop étroit', { box: { ...box, right: box.left + MIN_BOX_SIDE / 2 } }],
    ['cadre trop bas', { box: { ...box, bottom: box.top + MIN_BOX_SIDE / 2 } }],
  ])('refuse %s', (_name, change) => {
    expect(() => createPageGrid({ ...base, ...change })).toThrow(RangeError)
  })
})

describe('couleurs au choix (retour QA du 12 déc.)', () => {
  it('accepte n’importe quelle couleur écrite #rrggbb sur une case', () => {
    expect(createPageGrid({ ...base, marks: { '1,1': '#ff9ec4', '1,2': '#000000', '2,1': '#ffffff' } }).marks).toHaveProperty(['1,1'], '#ff9ec4')
  })

  it.each(['red', '#fff', '#GGGGGG', '#FF9EC4', 'url(#x)', '#ff9ec4;', 'rgb(0,0,0)', ''])('refuse « %s » : seul un code #rrggbb en minuscules est gardé', (color) => {
    expect(() => createPageGrid({ ...base, marks: { '1,1': color } })).toThrow(RangeError)
  })

  it.each([
    ['#FF9EC4', '#ff9ec4'],
    ['ff9ec4', '#ff9ec4'],
    ['  #Ff9Ec4 ', '#ff9ec4'],
  ])('lit le code saisi « %s »', (typed, kept) => {
    expect(parseMarkColor(typed)).toBe(kept)
  })

  it.each(['', '#', '#ff9ec', '#ff9ec41', 'rose', '#ff 9ec', '##ff9ec4'])('ne lit pas « %s »', (typed) => {
    expect(parseMarkColor(typed)).toBeNull()
  })

  it('repropose les couleurs au choix qui servent sur la grille, et celle en cours, sans la palette ni doublon', () => {
    const marks = { '1,1': '#ff9ec4', '1,2': orange as string, '2,1': '#ff9ec4', '2,2': '#101010' }
    expect(customMarkColors(marks, '#abcdef')).toEqual(['#ff9ec4', '#101010', '#abcdef'])
    expect(customMarkColors(undefined, orange as string)).toEqual([])
    expect(customMarkColors(marks, '#101010')).toEqual(['#ff9ec4', '#101010'])
  })
})

describe('curseur de colonne : une place libre dans la grille (retour QA du 12 déc.)', () => {
  // Cadre 0,2–0,8, 10 colonnes de 0,06, colonne 1 à droite.
  it('dit la colonne sous le trait et sa place dans la case', () => {
    expect(cursorAt(grid, 0.755)).toMatchObject({ column: 1 })
    expect(cursorAt(grid, 0.755).offset).toBeCloseTo(0.25)
    expect(cursorAt(grid, 0.2).column).toBe(10)
  })

  it('reste au bord de la grille quand le doigt en sort', () => {
    // Arrondis des flottants : la place dans la case est comparée à peu près.
    expect(cursorAt(grid, 0).column).toBe(10)
    expect(cursorAt(grid, 0).offset).toBeCloseTo(0)
    expect(cursorAt(grid, 1).column).toBe(1)
    expect(cursorAt(grid, 1).offset).toBeCloseTo(1)
  })

  it('retrouve la position dans la page', () => {
    expect(cursorX(grid, 1, 0.25)).toBeCloseTo(0.755)
    expect(cursorX(grid, 10, 0.5)).toBeCloseTo(0.23)
  })
})

describe('gridRow', () => {
  it.each([
    [0, 1],
    [7, 8],
    [8, 1],
    [19, 4],
  ])('après %i rangs tricotés sur la grille, on est au rang %i (le diagramme recommence quand il est fini)', (done, row) => {
    expect(gridRow(createPageGrid({ ...base, done }))).toBe(row)
  })
})

describe('columnAtX', () => {
  it('donne la colonne sous une abscisse : la colonne 1 est à droite, la dernière à gauche', () => {
    const { box: b } = grid
    expect(columnAtX(grid, b.right - 0.001)).toBe(1)
    expect(columnAtX(grid, b.left + 0.001)).toBe(10)
  })

  it('reste dans la grille quand le doigt sort du cadre', () => {
    const { box: b } = grid
    expect(columnAtX(grid, b.right + 0.3)).toBe(1)
    expect(columnAtX(grid, b.left - 0.3)).toBe(10)
  })
})

describe('cellAt', () => {
  it('trouve la case sous un point de la page : rang 1 en bas, colonne 1 à droite', () => {
    const { box: b } = grid
    expect(cellAt(grid, b.right - 0.001, b.bottom - 0.001)).toEqual({ row: 1, column: 1 })
    expect(cellAt(grid, b.left + 0.001, b.top + 0.001)).toEqual({ row: 8, column: 10 })
  })

  it('rend null hors du cadre', () => {
    expect(cellAt(grid, 0.05, 0.4)).toBeNull()
    expect(cellAt(grid, 0.5, 0.9)).toBeNull()
  })
})

describe('cases colorées', () => {
  it('colore une case, la retouche pour l’enlever, et change de couleur sur une case déjà colorée', () => {
    const colored = toggleMark(undefined, 2, 3, orange as string)
    expect(colored).toEqual({ '2,3': orange })
    expect(toggleMark(colored, 2, 3, orange as string)).toEqual({})
    expect(toggleMark(colored, 2, 3, green as string)).toEqual({ '2,3': green })
  })

  it('ne modifie pas ce qu’on lui donne', () => {
    const marks = Object.freeze({ '1,1': orange as string })
    expect(toggleMark(marks, 1, 2, orange as string)).toEqual({ '1,1': orange, '1,2': orange })
    expect(marks).toEqual({ '1,1': orange })
  })

  it('efface tout, ou seulement une couleur', () => {
    const marks = { '1,1': orange as string, '1,2': green as string }
    expect(clearMarks(marks)).toEqual({})
    expect(clearMarks(marks, orange as string)).toEqual({ '1,2': green })
    expect(clearMarks(undefined, orange as string)).toEqual({})
  })

  it('oublie les cases qui sortent de la grille quand elle rétrécit', () => {
    const marks = { '1,1': orange as string, '8,10': orange as string, '3,6': green as string }
    expect(pruneMarks(marks, 5, 4)).toEqual({ '1,1': orange })
  })

  it('lit un rang : une couleur par colonne (la colonne 1 d’abord), null pour une case vide', () => {
    const marked = createPageGrid({ ...base, columns: 4, rows: 2, marks: { '1,1': orange as string, '1,3': green as string } })
    expect(markedRow(marked, 1)).toEqual([orange, null, green, null])
    expect(markedRow(marked, 2)).toEqual([null, null, null, null])
  })

  it('numérote les suites de plus de 3 cases de même couleur côte à côte', () => {
    const five = Object.fromEntries([1, 2, 3, 4, 5].map((c) => [`1,${c}`, orange as string]))
    const three = Object.fromEntries([7, 8, 9].map((c) => [`1,${c}`, orange as string]))
    const marked = createPageGrid({ ...base, marks: { ...five, ...three } })
    expect(markRuns(marked, 1)).toEqual([{ markerId: orange, start: 1, length: 5 }])
  })

  it('sépare deux couleurs voisines', () => {
    const marks = Object.fromEntries([1, 2, 3, 4].map((c) => [`1,${c}`, orange as string]).concat([1, 2, 3, 4].map((c) => [`1,${c + 4}`, green as string])))
    expect(markRuns(createPageGrid({ ...base, marks }), 1)).toEqual([
      { markerId: orange, start: 1, length: 4 },
      { markerId: green, start: 5, length: 4 },
    ])
  })
})

describe('rowBand', () => {
  it('place le rang 1 en bas du cadre et le dernier en haut', () => {
    const height = (box.bottom - box.top) / 8
    expect(rowBand(grid, 1)).toEqual({ top: box.bottom - height, bottom: box.bottom })
    expect(rowBand(grid, 8).top).toBeCloseTo(box.top)
  })
})

describe('columnBand', () => {
  it('place la colonne 1 à droite du cadre et la dernière à gauche', () => {
    const width = (box.right - box.left) / 10
    expect(columnBand(grid, 1)).toEqual({ left: box.right - width, right: box.right })
    expect(columnBand(grid, 10).left).toBeCloseTo(box.left)
  })
})

describe('moveCorner', () => {
  it('déplace aussi le coin haut droit et le coin bas gauche, chacun avec ses deux côtés', () => {
    expect(moveCorner(box, 'topRight', 0.9, 0.1)).toEqual({ ...box, right: 0.9, top: 0.1 })
    expect(moveCorner(box, 'bottomLeft', 0.1, 0.7)).toEqual({ ...box, left: 0.1, bottom: 0.7 })
  })

  it('garde ces deux coins dans la page, et le cadre ouvert', () => {
    expect(moveCorner(box, 'topRight', 1.4, -0.3)).toEqual({ ...box, right: 1, top: 0 })
    expect(moveCorner(box, 'bottomLeft', -0.3, 1.4)).toEqual({ ...box, left: 0, bottom: 1 })
    const topRight = moveCorner(box, 'topRight', 0, 0.95)
    expect(topRight.right - topRight.left).toBeCloseTo(MIN_BOX_SIDE)
    expect(topRight.bottom - topRight.top).toBeCloseTo(MIN_BOX_SIDE)
    const bottomLeft = moveCorner(box, 'bottomLeft', 0.95, 0)
    expect(bottomLeft.right - bottomLeft.left).toBeCloseTo(MIN_BOX_SIDE)
    expect(bottomLeft.bottom - bottomLeft.top).toBeCloseTo(MIN_BOX_SIDE)
  })

  it('déplace le coin haut gauche ou bas droit au point demandé', () => {
    expect(moveCorner(box, 'topLeft', 0.1, 0.15)).toEqual({ ...box, left: 0.1, top: 0.15 })
    expect(moveCorner(box, 'bottomRight', 0.9, 0.7)).toEqual({ ...box, right: 0.9, bottom: 0.7 })
  })

  it('reste dans la page', () => {
    expect(moveCorner(box, 'topLeft', -0.3, -0.3)).toEqual({ ...box, left: 0, top: 0 })
    expect(moveCorner(box, 'bottomRight', 1.4, 1.4)).toEqual({ ...box, right: 1, bottom: 1 })
  })

  it('ne ferme pas le cadre : une taille minimale reste', () => {
    const topLeft = moveCorner(box, 'topLeft', 0.95, 0.95)
    expect(topLeft.right - topLeft.left).toBeCloseTo(MIN_BOX_SIDE)
    expect(topLeft.bottom - topLeft.top).toBeCloseTo(MIN_BOX_SIDE)
    const bottomRight = moveCorner(box, 'bottomRight', 0, 0)
    expect(bottomRight.right - bottomRight.left).toBeCloseTo(MIN_BOX_SIDE)
    expect(bottomRight.bottom - bottomRight.top).toBeCloseTo(MIN_BOX_SIDE)
  })
})

describe('clampCount', () => {
  it('reste entre 1 et le maximum, en nombre entier', () => {
    expect(clampCount(0)).toBe(1)
    expect(clampCount(7.4)).toBe(7)
    expect(clampCount(MAX_GRID_SIDE + 50)).toBe(MAX_GRID_SIDE)
  })
})

describe('gridRegion : la zone de page qu’on montre pour une grille', () => {
  it('entoure le cadre d’une marge, pour les numéros de rang et de colonne', () => {
    const region = gridRegion({ left: 0.1, top: 0.2, right: 0.9, bottom: 0.6 })
    expect(region.x).toBeCloseTo(0.1 - GRID_MARGIN)
    expect(region.y).toBeCloseTo(0.2 - GRID_MARGIN)
    expect(region.w).toBeCloseTo(0.8 + 2 * GRID_MARGIN)
    expect(region.h).toBeCloseTo(0.4 + 2 * GRID_MARGIN)
  })

  it('reste dans la page quand le cadre en touche le bord', () => {
    expect(gridRegion({ left: 0, top: 0, right: 1, bottom: 1 })).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    const corner = gridRegion({ left: 0.9, top: 0.9, right: 1, bottom: 1 })
    expect(corner.x + corner.w).toBeCloseTo(1)
    expect(corner.y + corner.h).toBeCloseTo(1)
  })
})

describe('inRegion : la grille dans le repère de la zone montrée', () => {
  it('ramène le cadre en fractions de la zone, colonnes et rangs inchangés', () => {
    const grid = { box: { left: 0.2, top: 0.3, right: 0.6, bottom: 0.5 }, columns: 4, rows: 2 }
    const local = inRegion(grid, { x: 0.1, y: 0.2, w: 0.6, h: 0.4 })
    expect(local.box.left).toBeCloseTo(0.1 / 0.6)
    expect(local.box.right).toBeCloseTo(0.5 / 0.6)
    expect(local.box.top).toBeCloseTo(0.1 / 0.4)
    expect(local.box.bottom).toBeCloseTo(0.3 / 0.4)
    expect(local).toMatchObject({ columns: 4, rows: 2 })
  })
})

describe('nextGridName', () => {
  const named = (name: string) => ({ name })
  it('commence à « Grille 1 »', () => {
    expect(nextGridName([])).toBe('Grille 1')
  })

  it('prend le premier numéro libre, sans reprendre un nom déjà donné', () => {
    expect(nextGridName([named('Grille 1'), named('Grille 2')])).toBe('Grille 3')
    expect(nextGridName([named('Grille 1'), named('Grille 3')])).toBe('Grille 2')
    expect(nextGridName([named('Talon'), named('Pied')])).toBe('Grille 1')
  })
})

describe('snapToLines', () => {
  const lines = [0.2, 0.5, 0.8]
  it('colle au filet le plus proche quand il est à portée', () => {
    expect(snapToLines(0.52, lines, 0.05)).toBe(0.5)
    expect(snapToLines(0.77, lines, 0.05)).toBe(0.8)
  })
  it('laisse la valeur libre quand aucun filet n’est à portée', () => {
    expect(snapToLines(0.65, lines, 0.05)).toBe(0.65)
    expect(snapToLines(0.3, [], 0.05)).toBe(0.3)
  })
  it('choisit le plus proche de deux filets à portée', () => {
    expect(snapToLines(0.34, [0.3, 0.36], 0.1)).toBe(0.36)
  })
})

describe('paintMarks', () => {
  it('colore toutes les cases données, remplace une autre couleur, garde le reste', () => {
    const marks = { '1,1': green as string, '5,5': green as string }
    expect(paintMarks(marks, ['1,1', '2,3'], orange as string)).toEqual({ '1,1': orange, '2,3': orange, '5,5': green })
  })

  it('part d’une grille sans case colorée, et ne change rien sans case', () => {
    expect(paintMarks(undefined, ['1,2'], orange as string)).toEqual({ '1,2': orange })
    expect(paintMarks({ '1,1': orange as string }, [], green as string)).toEqual({ '1,1': orange })
  })
})
