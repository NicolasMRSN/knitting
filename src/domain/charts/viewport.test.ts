import { describe, expect, it } from 'vitest'
import {
  MAX_SCALE,
  beginPinch,
  cellAt,
  centerOn,
  clampAxis,
  clampScale,
  clampView,
  colLabelStep,
  colLeft,
  columnAt,
  contentSize,
  easeOutCubic,
  ensureColVisible,
  ensureRowVisible,
  fitScale,
  fitView,
  isFit,
  isLowDetail,
  lerpView,
  panBy,
  pinchView,
  rowLabelStep,
  toggleFit,
  workScale,
  zoomAt,
  zoomPercent,
  type Frame,
  type View,
} from './viewport'

// Grille de démonstration de la maquette : 40 colonnes × 48 rangs, cases 30 × 26, téléphone 360 × 520.
const frame: Frame = {
  geometry: { cols: 40, rows: 48, cellWidth: 30, cellHeight: 26 },
  viewport: { width: 360, height: 520 },
}

describe('échelles', () => {
  it('calcule la taille du contenu', () => {
    expect(contentSize(frame.geometry)).toEqual({ width: 1200, height: 1248 })
  })

  it("« tout voir » : l'échelle fait tenir tout le tableau dans le conteneur", () => {
    expect(fitScale(frame)).toBeCloseTo(0.3)
  })

  it('zoom de travail : environ 20 rangs visibles', () => {
    expect(workScale(frame)).toBeCloseTo(1)
    expect(workScale(frame, 10)).toBeCloseTo(2)
  })

  it('le zoom de travail reste au moins 1,5 fois « tout voir »', () => {
    // 100 rangs visibles donneraient 0,2 : on remonte au plancher 1,5 × 0,3
    expect(workScale(frame, 100)).toBeCloseTo(fitScale(frame) * 1.5)
  })

  it("borne l'échelle entre la moitié de « tout voir » et le maximum", () => {
    expect(clampScale(frame, 0.01)).toBeCloseTo(0.15)
    expect(clampScale(frame, 1)).toBe(1)
    expect(clampScale(frame, 100)).toBe(MAX_SCALE)
  })

  it('reconnaît « tout voir » avec une tolérance de 3 %', () => {
    expect(isFit(frame, 0.3)).toBe(true)
    expect(isFit(frame, 0.305)).toBe(true)
    expect(isFit(frame, 0.32)).toBe(false)
  })

  it('passe en mode « image » quand les cases deviennent minuscules', () => {
    expect(isLowDetail(frame, 0.3)).toBe(true)
    expect(isLowDetail(frame, 1)).toBe(false)
  })

  it('exprime le zoom en pourcentage du zoom de travail', () => {
    expect(zoomPercent(frame, 1)).toBe(100)
    expect(zoomPercent(frame, 2)).toBe(200)
  })
})

describe('bornes de déplacement', () => {
  it('une image plus petite que le conteneur flotte librement dedans', () => {
    expect(clampAxis(-10, 100, 300)).toBe(0)
    expect(clampAxis(50, 100, 300)).toBe(50)
    expect(clampAxis(250, 100, 300)).toBe(200)
  })

  it('une image plus grande ne quitte jamais les bords', () => {
    expect(clampAxis(10, 500, 300)).toBe(0)
    expect(clampAxis(-100, 500, 300)).toBe(-100)
    expect(clampAxis(-900, 500, 300)).toBe(-200)
  })

  it("clampView borne x et y sans toucher à l'échelle", () => {
    expect(clampView(frame, { scale: 1, x: 40, y: -5000 })).toEqual({ scale: 1, x: 0, y: -728 })
  })
})

describe('vues', () => {
  it('fitView centre le tableau entier', () => {
    const v = fitView(frame)
    expect(v.scale).toBeCloseTo(0.3)
    expect(v.x).toBeCloseTo(0)
    expect(v.y).toBeCloseTo(72.8)
  })

  it('centerOn place le rang et la colonne courants au centre', () => {
    expect(centerOn(frame, 1, 24, 20)).toEqual({ scale: 1, x: -435, y: -377 })
  })

  it('centerOn reste dans les bords quand le rang est au coin', () => {
    // colonne 1 à droite : le coin rang 48 / colonne 1 est en haut à droite
    expect(centerOn(frame, 1, 48, 1)).toEqual({ scale: 1, x: -840, y: 0 })
    expect(centerOn(frame, 1, 48, 40)).toEqual({ scale: 1, x: 0, y: 0 })
    expect(centerOn(frame, 1, 1, 20)).toEqual({ scale: 1, x: -435, y: -728 })
  })

  it("centerOn borne l'échelle demandée", () => {
    expect(centerOn(frame, 99, 48, 1).scale).toBe(MAX_SCALE)
  })

  it('zoomAt garde fixe le point sous le doigt', () => {
    const start: View = { scale: 1, x: -100, y: -200 }
    expect(zoomAt(frame, start, 2, 180, 260)).toEqual({ scale: 2, x: -380, y: -660 })
  })

  it("zoomAt borne l'échelle", () => {
    expect(zoomAt(frame, { scale: 1, x: 0, y: 0 }, 100, 0, 0).scale).toBe(MAX_SCALE)
  })

  it('panBy déplace et borne', () => {
    const start: View = { scale: 1, x: -100, y: -200 }
    expect(panBy(frame, start, 30, -50)).toEqual({ scale: 1, x: -70, y: -250 })
    expect(panBy(frame, start, 500, 0).x).toBe(0)
  })

  it('toggleFit : « tout voir » → zoom de travail centré sur le rang', () => {
    const fit = fitView(frame)
    expect(toggleFit(frame, fit, 1, 20)).toEqual(centerOn(frame, workScale(frame), 1, 20))
  })

  it('toggleFit : zoom de travail → « tout voir »', () => {
    expect(toggleFit(frame, { scale: 1, x: 0, y: 0 }, 1, 20)).toEqual(fitView(frame))
  })
})

describe('animation', () => {
  const from: View = { scale: 1, x: 0, y: 0 }
  const to: View = { scale: 2, x: -100, y: -40 }

  it("interpole linéairement entre deux vues", () => {
    expect(lerpView(from, to, 0)).toEqual(from)
    expect(lerpView(from, to, 0.5)).toEqual({ scale: 1.5, x: -50, y: -20 })
    expect(lerpView(from, to, 1)).toEqual(to)
  })

  it('ralentit vers la fin (ease-out cubique)', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875)
  })

  it('borne le temps entre 0 et 1', () => {
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(3)).toBe(1)
  })
})

describe('pincement', () => {
  const start: View = { scale: 1, x: -100, y: -200 }

  it("garde le point entre les doigts fixe pendant l'écartement", () => {
    const pinch = beginPinch(start, { x: 100, y: 260 }, { x: 260, y: 260 })
    expect(pinchView(frame, pinch, { x: 60, y: 260 }, { x: 300, y: 260 })).toEqual({
      scale: 1.5,
      x: -240,
      y: -430,
    })
  })

  it('supporte deux doigts confondus au départ', () => {
    const pinch = beginPinch(start, { x: 100, y: 100 }, { x: 100, y: 100 })
    expect(pinch.distance).toBe(1)
  })

  it("borne l'échelle", () => {
    const pinch = beginPinch(start, { x: 100, y: 260 }, { x: 110, y: 260 })
    expect(pinchView(frame, pinch, { x: 0, y: 260 }, { x: 360, y: 260 }).scale).toBe(MAX_SCALE)
  })
})

describe('suivi du rang et de la colonne', () => {
  it('ne bouge pas quand le rang est confortablement visible', () => {
    const view: View = { scale: 1, x: 0, y: -300 }
    expect(ensureRowVisible(frame, view, 24)).toBe(view)
  })

  it('remonte la vue quand le rang approche du bord haut', () => {
    const view: View = { scale: 1, x: 0, y: -520 }
    // rang 36 : haut à y = -520 + 12 × 26 = -208 → hors écran
    expect(ensureRowVisible(frame, view, 36).y).toBeGreaterThan(view.y)
  })

  it('descend la vue quand le rang approche du bord bas', () => {
    expect(ensureRowVisible(frame, { scale: 1, x: 0, y: 0 }, 12)).toEqual({ scale: 1, x: 0, y: -520 })
  })

  it('reste dans les bords du tableau pour les rangs extrêmes', () => {
    expect(ensureRowVisible(frame, { scale: 1, x: 0, y: 0 }, 1).y).toBe(-728)
    expect(ensureRowVisible(frame, { scale: 1, x: 0, y: -300 }, 48).y).toBe(0)
  })

  it('mode « centre » : centre toujours le rang', () => {
    expect(ensureRowVisible(frame, { scale: 1, x: 0, y: 0 }, 12, 'center').y).toBe(-689)
  })

  it("suit la colonne vers la droite de l'écran (numéros décroissants)", () => {
    expect(ensureColVisible(frame, { scale: 1, x: 0, y: 0 }, 21).x).toBe(-285)
  })

  it("suit la colonne vers la gauche de l'écran (numéros croissants)", () => {
    expect(ensureColVisible(frame, { scale: 1, x: -285, y: 0 }, 40).x).toBe(0)
  })

  it('ne bouge pas quand la colonne est visible', () => {
    const view: View = { scale: 1, x: -285, y: 0 }
    expect(ensureColVisible(frame, view, 21)).toBe(view)
  })
})

describe('colonne 1 à droite', () => {
  it('colLeft place la colonne 1 à droite et la dernière à gauche', () => {
    const { geometry } = frame
    expect(colLeft(geometry, 1)).toBe(1170)
    expect(colLeft(geometry, 40)).toBe(0)
    expect(colLeft(geometry, 20)).toBe(600)
  })
})

describe('repérage', () => {
  const view: View = { scale: 1, x: -100, y: -200 }

  it('trouve la case sous un point (rang 1 en bas)', () => {
    // contenu : x = 50 + 100 = 150 → 6e case depuis la gauche = colonne 35 (la 1 est à droite) ;
    // y = 20 + 200 = 220 → ligne 8 → rang 48 - 8 = 40
    expect(cellAt(frame, view, { x: 50, y: 20 })).toEqual({ row: 40, stitch: 35 })
    expect(cellAt(frame, { scale: 1, x: 0, y: 0 }, { x: 5, y: 1243 })).toEqual({ row: 1, stitch: 40 })
    expect(cellAt(frame, { scale: 1, x: 0, y: 0 }, { x: 1195, y: 1243 })).toEqual({ row: 1, stitch: 1 })
  })

  it("renvoie null hors de l'image", () => {
    expect(cellAt(frame, { scale: 0.3, x: 0, y: 72.8 }, { x: 10, y: 10 })).toBeNull()
    expect(cellAt(frame, { scale: 0.3, x: 0, y: 72.8 }, { x: 10, y: 500 })).toBeNull()
    expect(cellAt(frame, { scale: 0.3, x: 0, y: 72.8 }, { x: -5, y: 100 })).toBeNull()
    expect(cellAt(frame, { scale: 0.3, x: 0, y: 72.8 }, { x: 400, y: 100 })).toBeNull()
  })

  it('columnAt borne la colonne à la grille', () => {
    expect(columnAt(frame, view, 50)).toBe(35)
    expect(columnAt(frame, view, -9999)).toBe(40)
    expect(columnAt(frame, view, 99999)).toBe(1)
  })

  it('espace les numéros quand les cases sont petites', () => {
    expect(colLabelStep(30)).toBe(1)
    expect(colLabelStep(15)).toBe(2)
    expect(colLabelStep(9)).toBe(5)
    expect(colLabelStep(4)).toBe(10)
    expect(rowLabelStep(26)).toBe(1)
    expect(rowLabelStep(10)).toBe(5)
    expect(rowLabelStep(4)).toBe(10)
  })
})
