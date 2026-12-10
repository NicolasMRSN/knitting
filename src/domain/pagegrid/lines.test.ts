import { describe, expect, it } from 'vitest'
import { addLine, interiorLines, linePosition, moveLine, removeLine } from './lines'
import { cellAt, columnAtX, columnBand, createPageGrid, MARK_COLORS, rowBand, type GridProposal } from './pagegrid'

const [orange, green] = MARK_COLORS as unknown as [string, string]
// Cadre 0,2 → 0,8 en largeur (0,6), 0,2 → 0,6 en hauteur (0,4) : colonnes de 0,15 et rangs de 0,1.
const proposal: GridProposal = { box: { left: 0.2, top: 0.2, right: 0.8, bottom: 0.6 }, columns: 4, rows: 4 }

describe('cases à lignes déplacées (columnCuts / rowCuts)', () => {
  it('sans lignes déplacées, les cases sont régulières', () => {
    expect(columnBand(proposal, 1).left).toBeCloseTo(0.65)
    expect(rowBand(proposal, 1).top).toBeCloseTo(0.5)
  })

  it('suit les lignes déplacées : colonne 1 à droite, rang 1 en bas', () => {
    const moved: GridProposal = { ...proposal, columnCuts: [0.3, 0.5, 0.9], rowCuts: [0.1, 0.5, 0.6] }
    // Colonnes de gauche à droite : 0,2→0,38 | 0,38→0,5 | 0,5→0,74 | 0,74→0,8
    expect(columnBand(moved, 4).left).toBeCloseTo(0.2)
    expect(columnBand(moved, 4).right).toBeCloseTo(0.38)
    expect(columnBand(moved, 1).left).toBeCloseTo(0.74)
    expect(columnBand(moved, 1).right).toBeCloseTo(0.8)
    // Rangs de haut en bas : 0,2→0,24 | 0,24→0,4 | 0,4→0,44 | 0,44→0,6, rang 1 en bas
    expect(rowBand(moved, 4).top).toBeCloseTo(0.2)
    expect(rowBand(moved, 1).top).toBeCloseTo(0.44)
    expect(rowBand(moved, 1).bottom).toBeCloseTo(0.6)
  })

  it('retrouve la case et la colonne sous un point', () => {
    const moved: GridProposal = { ...proposal, columnCuts: [0.3, 0.5, 0.9], rowCuts: [0.1, 0.5, 0.6] }
    expect(columnAtX(moved, 0.3)).toBe(4)
    expect(columnAtX(moved, 0.45)).toBe(3)
    expect(columnAtX(moved, 0.79)).toBe(1)
    expect(columnAtX(moved, 0.05)).toBe(4)
    expect(columnAtX(moved, 0.95)).toBe(1)
    expect(cellAt(moved, 0.76, 0.5)).toEqual({ row: 1, column: 1 })
    expect(cellAt(moved, 0.3, 0.22)).toEqual({ row: 4, column: 4 })
    expect(cellAt(moved, 0.9, 0.5)).toBeNull()
  })
})

describe('createPageGrid et les lignes déplacées', () => {
  const base = { id: 'g', name: 'G', documentId: 'd', page: 1, ...proposal }
  it('garde des lignes valides, et rien quand il n’y en a pas', () => {
    expect(createPageGrid(base)).not.toHaveProperty('columnCuts')
    const made = createPageGrid({ ...base, columnCuts: [0.2, 0.5, 0.9], rowCuts: [0.3, 0.6, 0.8] })
    expect(made.columnCuts).toEqual([0.2, 0.5, 0.9])
    expect(made.rowCuts).toEqual([0.3, 0.6, 0.8])
  })
  it.each([
    ['trop peu de lignes de colonnes', { columnCuts: [0.5] }],
    ['lignes dans le désordre', { columnCuts: [0.5, 0.4, 0.9] }],
    ['lignes confondues', { rowCuts: [0.3, 0.3, 0.9] }],
    ['ligne hors du cadre', { rowCuts: [0, 0.5, 0.9] }],
    ['ligne qui n’est pas un nombre', { rowCuts: [0.1, Number.NaN, 0.9] }],
  ])('refuse %s', (_label, change) => {
    expect(() => createPageGrid({ ...base, ...change })).toThrow(RangeError)
  })
})

describe('interiorLines et linePosition', () => {
  it('une grille de N colonnes a N − 1 lignes entre elles', () => {
    expect(interiorLines(proposal, 'column')).toBe(3)
    expect(interiorLines({ ...proposal, rows: 1 }, 'row')).toBe(0)
  })
  it('donne la place d’une ligne dans la page, régulière ou déplacée', () => {
    expect(linePosition(proposal, 'column', 1)).toBeCloseTo(0.35)
    expect(linePosition(proposal, 'row', 2)).toBeCloseTo(0.4)
    expect(linePosition({ ...proposal, columnCuts: [0.3, 0.5, 0.9] }, 'column', 1)).toBeCloseTo(0.38)
  })
})

describe('moveLine', () => {
  it('déplace une ligne et garde les autres où elles étaient', () => {
    const moved = moveLine(proposal, 'column', 2, 0.55)
    expect(linePosition(moved, 'column', 2)).toBeCloseTo(0.55)
    expect(linePosition(moved, 'column', 1)).toBeCloseTo(0.35)
    expect(linePosition(moved, 'column', 3)).toBeCloseTo(0.65)
    expect(proposal).not.toHaveProperty('columnCuts')
  })
  it('ne franchit pas ses voisines, ni le cadre', () => {
    const left = moveLine(proposal, 'column', 2, 0.1)
    expect(linePosition(left, 'column', 2)).toBeGreaterThan(linePosition(left, 'column', 1))
    const right = moveLine(proposal, 'row', 1, 0.9)
    expect(linePosition(right, 'row', 1)).toBeLessThan(linePosition(right, 'row', 2))
  })
  it('revenir à la place régulière retire la ligne déplacée', () => {
    const there = moveLine(proposal, 'row', 2, 0.45)
    expect(there.rowCuts).toBeDefined()
    expect(moveLine(there, 'row', 2, 0.4)).not.toHaveProperty('rowCuts')
  })
  it('ignore une ligne qui n’existe pas', () => {
    expect(moveLine(proposal, 'column', 0, 0.5)).toBe(proposal)
    expect(moveLine(proposal, 'column', 4, 0.5)).toBe(proposal)
  })
})

describe('addLine : couper une case en deux', () => {
  it('ajoute une colonne au milieu de la case qui suit la ligne, et les autres lignes ne bougent pas', () => {
    const more = addLine(proposal, 'column', 1)
    expect(more.columns).toBe(5)
    expect(linePosition(more, 'column', 1)).toBeCloseTo(0.35)
    expect(linePosition(more, 'column', 2)).toBeCloseTo(0.425)
    expect(linePosition(more, 'column', 3)).toBeCloseTo(0.5)
    expect(linePosition(more, 'column', 4)).toBeCloseTo(0.65)
  })
  it('sans ligne choisie (0), coupe la première case', () => {
    const more = addLine(proposal, 'row', 0)
    expect(more.rows).toBe(5)
    expect(linePosition(more, 'row', 1)).toBeCloseTo(0.25)
  })
  it('les cases colorées suivent : celle qu’on coupe donne deux cases colorées, les suivantes se décalent', () => {
    const marked = { ...proposal, marks: { '1,1': orange, '1,2': green, '3,4': orange } }
    // Colonnes (1 à droite) : la case après la ligne 2 est la colonne 2 (index 2 depuis la gauche).
    const more = addLine(marked, 'column', 2)
    expect(more.columns).toBe(5)
    expect(more.marks).toEqual({ '1,1': orange, '1,2': green, '1,3': green, '3,5': orange })
  })
  it('même chose pour les rangs (le rang 1 reste en bas)', () => {
    const marked = { ...proposal, marks: { '1,1': orange, '2,1': green, '4,2': orange } }
    // Rangs de haut en bas : 4, 3, 2, 1 ; la case après la ligne 1 est le rang 3.
    const more = addLine(marked, 'row', 1)
    expect(more.rows).toBe(5)
    expect(more.marks).toEqual({ '1,1': orange, '2,1': green, '5,2': orange })
  })
  it('refuse d’aller au-delà du maximum de colonnes', () => {
    const wide = { ...proposal, columns: 200 }
    expect(addLine(wide, 'column', 1)).toBe(wide)
  })
  it('ignore une case qui n’existe pas', () => {
    expect(addLine(proposal, 'column', 4)).toBe(proposal)
    expect(addLine(proposal, 'column', -1)).toBe(proposal)
  })
})

describe('removeLine : fusionner deux cases', () => {
  it('retire la ligne : une colonne de moins, les autres lignes ne bougent pas', () => {
    const fewer = removeLine(proposal, 'column', 2)
    expect(fewer.columns).toBe(3)
    expect(linePosition(fewer, 'column', 1)).toBeCloseTo(0.35)
    expect(linePosition(fewer, 'column', 2)).toBeCloseTo(0.65)
  })
  it('les cases colorées des deux cases fusionnées se rejoignent, les suivantes se décalent', () => {
    // Colonnes 4 3 2 1 de gauche à droite ; la ligne 2 sépare les colonnes 3 et 2.
    const marked = { ...proposal, marks: { '1,1': orange, '1,2': green, '2,3': orange, '1,4': orange } }
    const fewer = removeLine(marked, 'column', 2)
    expect(fewer.columns).toBe(3)
    // Colonnes 3 et 2 fusionnent (la 3 prime), la colonne 1 reste la 1, la colonne 4 devient la 3.
    expect(fewer.marks).toEqual({ '1,1': orange, '1,2': green, '2,2': orange, '1,3': orange })
  })
  it('même chose pour les rangs', () => {
    const marked = { ...proposal, marks: { '1,1': orange, '2,2': green, '3,1': orange, '4,1': orange } }
    // Rangs de haut en bas : 4, 3, 2, 1 ; la ligne 2 sépare les rangs 3 et 2.
    const fewer = removeLine(marked, 'row', 2)
    expect(fewer.rows).toBe(3)
    expect(fewer.marks).toEqual({ '1,1': orange, '2,2': green, '2,1': orange, '3,1': orange })
  })
  it('deux cases colorées fusionnées sur le même rang : celle qui vient en premier dans la page garde sa couleur', () => {
    // Colonnes 3 et 2 fusionnent ; la colonne 3 est avant la 2 dans la page.
    const marked = { ...proposal, marks: { '1,3': orange, '1,2': green } }
    expect(removeLine(marked, 'column', 2).marks).toEqual({ '1,2': orange })
  })
  it('garde la couleur de la seconde case quand la première est vide', () => {
    const marked = { ...proposal, marks: { '1,2': green } }
    expect(removeLine(marked, 'column', 2).marks).toEqual({ '1,2': green })
  })
  it('ignore une ligne qui n’existe pas', () => {
    expect(removeLine(proposal, 'column', 0)).toBe(proposal)
    expect(removeLine({ ...proposal, columns: 1 }, 'column', 1).columns).toBe(1)
  })
  it('retirer une ligne déplacée garde les autres à leur place', () => {
    const moved: GridProposal = { ...proposal, columnCuts: [0.3, 0.5, 0.9] }
    const fewer = removeLine(moved, 'column', 2)
    expect(fewer.columns).toBe(3)
    expect(linePosition(fewer, 'column', 1)).toBeCloseTo(0.38)
    expect(linePosition(fewer, 'column', 2)).toBeCloseTo(0.74)
  })
})
