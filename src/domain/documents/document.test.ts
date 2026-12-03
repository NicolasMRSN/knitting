import { describe, expect, it } from 'vitest'
import { clampPage, createDocument, fitWidthView, nextNotesSize, pageFrame, renderScale, stepPage } from './document'

describe('createDocument', () => {
  const base = { id: 'd1', projectId: 'p1', pageCount: 5, now: 1000 }

  it("garde l'identité du projet, le nombre de pages et la date d'ajout", () => {
    expect(createDocument({ ...base, fileName: 'chale.pdf' })).toEqual({
      id: 'd1',
      projectId: 'p1',
      name: 'chale',
      pageCount: 5,
      addedAt: 1000,
    })
  })

  it("retire l'extension .pdf quelle que soit la casse, pas les autres points", () => {
    expect(createDocument({ ...base, fileName: 'Patron v2.PDF' }).name).toBe('Patron v2')
    expect(createDocument({ ...base, fileName: 'mon.patron.pdf' }).name).toBe('mon.patron')
    expect(createDocument({ ...base, fileName: 'sans-extension' }).name).toBe('sans-extension')
  })

  it("donne un nom par défaut quand le fichier n'en a pas", () => {
    expect(createDocument({ ...base, fileName: '  .pdf ' }).name).toBe('Patron')
    expect(createDocument({ ...base, fileName: '' }).name).toBe('Patron')
  })

  it('refuse un identifiant vide ou un PDF sans page', () => {
    expect(() => createDocument({ ...base, id: '', fileName: 'a.pdf' })).toThrow(RangeError)
    expect(() => createDocument({ ...base, projectId: '', fileName: 'a.pdf' })).toThrow(RangeError)
    expect(() => createDocument({ ...base, pageCount: 0, fileName: 'a.pdf' })).toThrow(RangeError)
    expect(() => createDocument({ ...base, pageCount: 2.5, fileName: 'a.pdf' })).toThrow(RangeError)
  })
})

describe('pages', () => {
  it('garde la page dans 1…total', () => {
    expect(clampPage(0, 5)).toBe(1)
    expect(clampPage(3, 5)).toBe(3)
    expect(clampPage(9, 5)).toBe(5)
  })

  it('avance et recule sans sortir du document', () => {
    expect(stepPage(1, 5, -1)).toBe(1)
    expect(stepPage(2, 5, 1)).toBe(3)
    expect(stepPage(5, 5, 1)).toBe(5)
  })
})

describe('taille du conteneur de notes', () => {
  it('fait défiler normal → grand → réduit → normal', () => {
    expect(nextNotesSize('small')).toBe('large')
    expect(nextNotesSize('large')).toBe('min')
    expect(nextNotesSize('min')).toBe('small')
  })
})

describe("vue d'une page", () => {
  const frame = pageFrame({ width: 600, height: 800 }, { width: 300, height: 120 })

  it("décrit la page comme une image d'une seule case", () => {
    expect(frame.geometry).toEqual({ cols: 1, rows: 1, cellWidth: 600, cellHeight: 800 })
    expect(frame.viewport).toEqual({ width: 300, height: 120 })
  })

  it('« largeur » : le texte remplit la largeur, on commence en haut de la page', () => {
    expect(fitWidthView(frame)).toEqual({ scale: 0.5, x: 0, y: 0 })
  })
})

describe('échelle de rendu du canvas', () => {
  it('suit le zoom et la densité de l\'écran, par paliers de 0,5 pour ne pas redessiner à chaque pincement', () => {
    expect(renderScale(1, 2)).toBe(2)
    expect(renderScale(0.6, 2)).toBe(1.5)
    expect(renderScale(1.1, 1)).toBe(1.5)
  })

  it('reste entre 1 (page lisible) et 4 (mémoire d\'un téléphone)', () => {
    expect(renderScale(0.2, 1)).toBe(1)
    expect(renderScale(3, 2)).toBe(4)
  })
})
