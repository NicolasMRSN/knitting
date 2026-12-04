import { describe, expect, it } from 'vitest'
import { clampCount, columnBand, createPageGrid, diagramRow, MAX_GRID_SIDE, MIN_BOX_SIDE, moveCorner, rowBand } from './pagegrid'

const box = { left: 0.2, top: 0.2, right: 0.8, bottom: 0.6 }
const grid = createPageGrid({ documentId: 'd1', page: 4, box, columns: 10, rows: 8 })

describe('createPageGrid', () => {
  it('garde ce qu’on lui donne quand c’est valide', () => {
    expect(grid).toEqual({ documentId: 'd1', page: 4, box, columns: 10, rows: 8 })
  })

  it.each([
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
    expect(() => createPageGrid({ documentId: 'd1', page: 4, box, columns: 10, rows: 8, ...change })).toThrow(RangeError)
  })
})

describe('diagramRow', () => {
  it('suit le rang du projet et recommence le diagramme quand il est fini', () => {
    expect(diagramRow(grid, 1)).toBe(1)
    expect(diagramRow(grid, 8)).toBe(8)
    expect(diagramRow(grid, 9)).toBe(1)
    expect(diagramRow(grid, 20)).toBe(4)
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
