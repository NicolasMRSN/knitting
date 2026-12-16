import { describe, expect, it } from 'vitest'
import type { Clip, PatternDocument, Stroke } from '../domain/documents'
import { MARK_COLORS, createPageGrid } from '../domain/pagegrid'
import {
  addPageGrid,
  createProject,
  createWrittenProject,
  linkPageGrids,
  setMarkerStyle,
  setReading,
  toggleGridMark,
  trackProject,
  type Project,
} from '../domain/projects'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  MAX_BACKUP_CHARS,
  parseBackup,
  serializeBackup,
  willExceedBackupLimit,
  type BackupAttachments,
} from './backup'
import { toBase64 } from './base64'

const base = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })

const pdfBytes = (text = '%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'): ArrayBuffer => new TextEncoder().encode(text).buffer
const patternDocument: PatternDocument = { id: 'd1', projectId: 'p1', name: 'Chale', pageCount: 4, addedAt: 2000 }
const clip: Clip = {
  id: 'c1',
  documentId: 'd1',
  name: 'Torsades',
  page: 2,
  region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
  createdAt: 3000,
}
const stroke: Stroke = {
  id: 's1',
  documentId: 'd1',
  page: 2,
  kind: 'highlighter',
  size: 'medium',
  color: '#f2b705',
  points: [
    { x: 0.1, y: 0.2 },
    { x: 0.6, y: 0.2 },
  ],
  createdAt: 3500,
}
const attachments: BackupAttachments = { documents: [{ document: patternDocument, data: pdfBytes() }], clips: [clip], strokes: [stroke] }
/** Entrée de document telle qu'écrite dans le fichier. */
const fileDocument = (over: Record<string, unknown> = {}) => ({
  ...patternDocument,
  data: toBase64(pdfBytes()),
  ...over,
})

const full: Project = {
  ...base,
  tracker: {
    ...base.tracker,
    row: 17,
    stitch: 23,
    counters: [
      { id: 'c1', name: 'Torsades', kind: 'manual', startRow: 1, value: 3 },
      { id: 'c2', name: 'Diminutions', kind: 'rule', startRow: 4, every: 6, times: 5 },
      { id: 'c3', name: 'Motif', kind: 'follow', startRow: 1, every: 8 },
      { id: 'c4', name: 'Rangs', kind: 'follow', startRow: 1 },
    ],
  },
  markers: [{ id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' }],
  overrides: { '3,4': 'm1', '5,6': null },
  rowMode: 'inverted',
  showRunCounts: false,
  updatedAt: 4242,
}

const envelope = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: 1, projects: [full], ...over })

describe('serializeBackup / parseBackup', () => {
  it('relit exactement ce qui a été exporté', () => {
    const other = { ...base, id: 'p2', name: 'Bonnet' }
    const text = serializeBackup([full, other], 5000)
    expect(parseBackup(text)).toEqual({ ok: true, projects: [full, other], documents: [], clips: [], strokes: [] })
  })

  it("marque le fichier : format, version et date d'export", () => {
    const parsed = JSON.parse(serializeBackup([base], 5000))
    expect(parsed).toMatchObject({ format: 'knitting-backup', version: 5, exportedAt: 5000 })
  })

  it('exporte une liste vide sans erreur', () => {
    expect(parseBackup(serializeBackup([], 1))).toEqual({ ok: true, projects: [], documents: [], clips: [], strokes: [] })
  })

  it('accepte un compteur créé avant le premier rang (startRow = 0)', () => {
    const early: Project = {
      ...base,
      tracker: { ...base.tracker, counters: [{ id: 'c0', name: 'Dès le début', kind: 'manual', startRow: 0, value: 0 }] },
    }
    expect(parseBackup(serializeBackup([early], 1))).toEqual({ ok: true, projects: [early], documents: [], clips: [], strokes: [] })
  })

  it('ignore les champs inconnus au lieu de les recopier', () => {
    const text = envelope({ projects: [{ ...full, secret: 'x' }] })
    const result = parseBackup(text)
    expect(result.ok && 'secret' in (result.projects[0] ?? {})).toBe(false)
  })
})

describe('parseBackup refuse les fichiers douteux (jamais de confiance aveugle)', () => {
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }

  it("ce n'est pas du JSON", () => {
    expect(failure('pas du json')).toMatch(/JSON/)
  })

  it("ce n'est pas une sauvegarde de cette application", () => {
    expect(failure('[]')).toMatch(/sauvegarde/)
    expect(failure(envelope({ format: 'autre' }))).toMatch(/sauvegarde/)
  })

  it("vient d'une version plus récente de l'application", () => {
    expect(failure(envelope({ version: BACKUP_VERSION + 1 }))).toMatch(/plus récente/)
  })

  it('contient un projet incohérent : rang au-delà de la grille', () => {
    const bad = { ...full, tracker: { ...full.tracker, row: 99 } }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it('contient un compteur de type inconnu', () => {
    const bad = { ...full, tracker: { ...full.tracker, counters: [{ id: 'c', name: 'x', kind: 'magie', startRow: 1 }] } }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it('contient un identifiant de projet vide ou en double', () => {
    expect(failure(envelope({ projects: [{ ...full, id: '' }] }))).toMatch(/Projet 1/)
    expect(failure(envelope({ projects: [full, full] }))).toMatch(/en double/)
  })

  it('est démesuré', () => {
    expect(failure('x'.repeat(MAX_BACKUP_CHARS + 1))).toMatch(/trop volumineux/)
  })
})

describe('sauvegarde complète : PDF et captures de zone', () => {
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }
  const withAttachments = (documents: unknown[], clips: unknown[] = []) => envelope({ documents, clips })

  it('relit les PDF octet pour octet et les captures telles quelles', () => {
    const result = parseBackup(serializeBackup([base], 1, attachments))
    if (!result.ok) throw new Error(result.error)
    expect(result.documents).toHaveLength(1)
    expect(result.documents[0]?.document).toEqual(patternDocument)
    expect([...new Uint8Array(result.documents[0]?.data as ArrayBuffer)]).toEqual([...new Uint8Array(pdfBytes())])
    expect(result.clips).toEqual([clip])
    // Un trait d'avant les zones est relu comme un trait des notes.
    expect(result.strokes).toEqual([{ ...stroke, zone: 'notes' }])
  })

  it('écrit les octets du PDF en base64 dans le fichier', () => {
    const parsed = JSON.parse(serializeBackup([base], 1, attachments))
    expect(parsed.documents).toEqual([fileDocument()])
    expect(parsed.clips).toEqual([clip])
  })

  it('accepte une sauvegarde v1 (sans PDF ni captures)', () => {
    const result = parseBackup(envelope({ version: 1 }))
    expect(result).toMatchObject({ ok: true, documents: [], clips: [], strokes: [] })
  })

  it('ignore les champs inconnus d’un PDF ou d’une capture', () => {
    const result = parseBackup(withAttachments([fileDocument({ secret: 'x' })], [{ ...clip, secret: 'y' }]))
    expect(result.ok && 'secret' in (result.documents[0]?.document ?? {})).toBe(false)
    expect(result.ok && 'secret' in (result.clips[0] ?? {})).toBe(false)
  })

  it('accepte un PDF dont l’en-tête suit quelques octets de bruit', () => {
    const noisy = fileDocument({ data: toBase64(pdfBytes('\n\n  %PDF-1.4\n')) })
    expect(parseBackup(withAttachments([noisy])).ok).toBe(true)
  })

  it.each([
    ['rattaché à un projet absent de la sauvegarde', fileDocument({ projectId: 'inconnu' }), /PDF 1/],
    ['sans page', fileDocument({ pageCount: 0 }), /PDF 1/],
    ['sans identifiant', fileDocument({ id: '' }), /PDF 1/],
    ['sans octets', fileDocument({ data: undefined }), /PDF 1/],
    ['au nom démesuré', fileDocument({ name: 'x'.repeat(256) }), /PDF 1/],
    ['dont les octets ne sont pas du base64', fileDocument({ data: 'pas du base64 !' }), /PDF 1/],
    ['qui n’est pas un PDF', fileDocument({ data: toBase64(pdfBytes('GIF89a....')) }), /PDF 1/],
    ['dont l’en-tête est trop loin', fileDocument({ data: toBase64(pdfBytes(`${' '.repeat(2000)}%PDF-1.7`)) }), /PDF 1/],
  ])('refuse un PDF %s', (_label, entry, message) => {
    expect(failure(withAttachments([entry]))).toMatch(message)
  })

  it('refuse deux PDF de même identifiant', () => {
    expect(failure(withAttachments([fileDocument(), fileDocument()]))).toMatch(/en double/)
  })

  it.each([
    ['rattachée à un PDF absent', { ...clip, documentId: 'inconnu' }],
    ['au-delà des pages du PDF', { ...clip, page: 5 }],
    ['sans page', { ...clip, page: 0 }],
    ['dont la zone sort de la page', { ...clip, region: { x: 0.8, y: 0, w: 0.5, h: 0.5 } }],
    ['dont la zone est minuscule', { ...clip, region: { x: 0, y: 0, w: 0.001, h: 0.5 } }],
    ['sans identifiant', { ...clip, id: '' }],
    ['sans zone', { ...clip, region: undefined }],
  ])('refuse une capture %s', (_label, entry) => {
    expect(failure(withAttachments([fileDocument()], [entry]))).toMatch(/Capture 1/)
  })

  it('refuse deux captures de même identifiant', () => {
    expect(failure(withAttachments([fileDocument()], [clip, clip]))).toMatch(/en double/)
  })

  it('refuse un fichier dont les PDF ne forment pas une liste', () => {
    expect(failure(envelope({ documents: 'oups' }))).toMatch(/sauvegarde/)
  })
})

describe('gribouillis dans la sauvegarde', () => {
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }
  const withStrokes = (strokes: unknown[]) => envelope({ documents: [fileDocument()], strokes })

  it('accepte une sauvegarde v2 (sans traits)', () => {
    const result = parseBackup(envelope({ version: 2, documents: [fileDocument()] }))
    expect(result).toMatchObject({ ok: true, strokes: [] })
  })

  it('écrit les traits dans le fichier et ignore leurs champs inconnus', () => {
    const parsed = JSON.parse(serializeBackup([base], 1, attachments))
    expect(parsed.strokes).toEqual([stroke])
    const result = parseBackup(withStrokes([{ ...stroke, secret: 'x' }]))
    expect(result.ok && 'secret' in (result.strokes[0] ?? {})).toBe(false)
  })

  it('garde la zone d’un trait : la fenêtre de la grille reste la fenêtre de la grille', () => {
    const result = parseBackup(withStrokes([{ ...stroke, zone: 'zone' }]))
    expect(result.ok && result.strokes[0]?.zone).toBe('zone')
  })

  it('garde la grille d’un trait : chaque grille garde ses gribouillis après un export', () => {
    const result = parseBackup(withStrokes([{ ...stroke, zone: 'zone', gridId: 'g1' }]))
    expect(result.ok && result.strokes[0]?.gridId).toBe('g1')
    const without = parseBackup(withStrokes([{ ...stroke, zone: 'zone' }]))
    expect(without.ok && 'gridId' in (without.strokes[0] ?? {})).toBe(false)
  })

  it.each([
    ['avec une grille sans nom', { ...stroke, gridId: '' }],
    ['rattaché à un PDF absent', { ...stroke, documentId: 'inconnu' }],
    ['au-delà des pages du PDF', { ...stroke, page: 5 }],
    ['sans page', { ...stroke, page: 0 }],
    ['sans identifiant', { ...stroke, id: '' }],
    ['sans point', { ...stroke, points: [] }],
    ['dont un point n’est pas un nombre', { ...stroke, points: [{ x: 'a', y: 0 }] }],
    ['de couleur hors palette', { ...stroke, color: '#123456' }],
    ['dans une zone inconnue', { ...stroke, zone: 'ailleurs' }],
    ['de type inconnu', { ...stroke, kind: 'pinceau' }],
    ['de taille inconnue', { ...stroke, size: 'énorme' }],
    ['aux points démesurés', { ...stroke, points: Array.from({ length: 2001 }, () => ({ x: 0.5, y: 0.5 })) }],
  ])('refuse un trait %s', (_label, entry) => {
    expect(failure(withStrokes([entry]))).toMatch(/Trait 1/)
  })

  it('refuse un fichier chargé d’un nombre déraisonnable de traits, sans les examiner un par un', () => {
    expect(failure(withStrokes(new Array(50_001).fill(0)))).toMatch(/Trop de traits/)
  })

  it('refuse deux traits de même identifiant', () => {
    expect(failure(withStrokes([stroke, stroke]))).toMatch(/en double/)
  })

  it('ramène dans la page un point qui en sort (même règle que le dessin)', () => {
    const result = parseBackup(withStrokes([{ ...stroke, points: [{ x: -1, y: 2 }] }]))
    expect(result.ok && result.strokes[0]?.points).toEqual([{ x: 0, y: 1 }])
  })
})

describe('willExceedBackupLimit (un export doit toujours pouvoir être réimporté)', () => {
  const doc = (bytes: number) => ({ document: patternDocument, data: new ArrayBuffer(bytes) })

  it('laisse passer une sauvegarde ordinaire', () => {
    expect(willExceedBackupLimit({ documents: [doc(10_000_000)], clips: [], strokes: [] })).toBe(false)
    expect(willExceedBackupLimit({ documents: [], clips: [], strokes: [] })).toBe(false)
  })

  it('prévient avant d’encoder des PDF dont le base64 dépasserait le plafond d’import', () => {
    // 3 octets -> 4 caractères : 115 Mo donnent ~153 M caractères, au-delà de MAX_BACKUP_CHARS.
    expect(willExceedBackupLimit({ documents: [doc(115_000_000)], clips: [], strokes: [] })).toBe(true)
  })

  it('additionne les PDF', () => {
    expect(willExceedBackupLimit({ documents: [doc(60_000_000), doc(60_000_000)], clips: [], strokes: [] })).toBe(true)
  })
})

describe('parseBackup : valeurs impossibles ou démesurées (fichier retouché ou abîmé)', () => {
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }
  const withTracker = (over: Record<string, unknown>) => envelope({ projects: [{ ...full, tracker: { ...full.tracker, ...over } }] })
  const counter = (over: Record<string, unknown>) => ({ id: 'c', name: 'x', kind: 'manual', startRow: 1, value: 0, ...over })

  it.each([
    ['un compteur manuel négatif (le moteur ne descend jamais sous 0)', withTracker({ counters: [counter({ value: -3 })] })],
    ['deux compteurs de même identifiant', withTracker({ counters: [counter({}), counter({ name: 'autre' })] })],
    ['une grille démesurée', withTracker({ totalRows: 1_000_000_000, totalStitches: 1_000_000_000 })],
    ['deux repères de même identifiant', envelope({ projects: [{ ...full, markers: [...full.markers, ...full.markers] }] })],
    ['un repère dont la couleur n’est pas une couleur hexadécimale (url(…) = requête réseau)', envelope({ projects: [{ ...full, markers: [{ ...(full.markers[0] as object), color: 'url(https://exemple.test/x)' }] }] })],
  ])('refuse %s', (_label, text) => {
    expect(failure(text)).toMatch(/Projet 1/)
  })

  it('refuse un PDF annonçant un nombre de pages démesuré', () => {
    const text = envelope({ documents: [{ ...patternDocument, data: toBase64(pdfBytes()), pageCount: 1_000_000 }] })
    expect(failure(text)).toMatch(/PDF 1/)
  })
})

describe('patrons écrits : sections et projet sans grille', () => {
  const written = createWrittenProject({
    id: 'w1',
    name: 'Pull Skratstillet',
    sections: [
      { id: 's1', name: 'Bas devant', rows: 20 },
      { id: 's2', name: 'Corps', rows: 100 },
    ],
    now: 1000,
  })
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }

  it('relit un projet sans grille avec ses sections (rien n’est perdu à l’aller-retour)', () => {
    const parsed = parseBackup(serializeBackup([written], 5000))
    expect(parsed).toEqual({ ok: true, projects: [written], documents: [], clips: [], strokes: [] })
  })

  it('refuse des sections qui ne totalisent pas les rangs du projet', () => {
    const bad = { ...written, tracker: { ...written.tracker, totalRows: 999 } }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it('refuse deux sections de même identifiant', () => {
    const bad = { ...written, sections: [...(written.sections ?? []), ...(written.sections ?? [])] }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it.each([0, -1, 1.5, 10_001])('refuse une section de %s rangs', (rows) => {
    const bad = { ...written, sections: [{ id: 's1', name: 'x', rows }] }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })
})

describe('grilles repérées sur le PDF', () => {
  const box = { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }
  const gridA = createPageGrid({ id: 'a', name: 'Grille A', documentId: 'd1', page: 4, box, columns: 10, rows: 8 })
  const gridB = createPageGrid({ id: 'b', name: 'Talon', documentId: 'd1', page: 5, box, columns: 6, rows: 4 })
  const start = createWrittenProject({ id: 'w1', name: 'Pull', sections: [{ id: 's1', name: 'Tout', rows: 40 }], now: 1000 })
  const withGrids = toggleGridMark(addPageGrid(addPageGrid(start, gridA, 2000), gridB, 3000), 'a', 2, 3, MARK_COLORS[0], 4000)
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }
  const withBadGrid = (change: Record<string, unknown>) => ({
    ...withGrids,
    pageGrids: [{ ...gridA, ...change }, gridB],
  })

  it('relit les grilles, celle qui est suivie et les cases colorées (rien n’est perdu à l’aller-retour)', () => {
    expect(parseBackup(serializeBackup([withGrids], 5000))).toEqual({ ok: true, projects: [withGrids], documents: [], clips: [], strokes: [] })
  })

  it.each([
    ['un cadre hors de la page', { box: { ...box, right: 1.5 } }],
    ['un cadre à l’envers', { box: { ...box, left: 0.95 } }],
    ['zéro colonne', { columns: 0 }],
    ['trop de rangs', { rows: 100_000 }],
    ['sans PDF', { documentId: '' }],
    ['une page 0', { page: 0 }],
    ['sans identifiant', { id: '' }],
    ['un ancien rang de départ 0', { startRow: 0 }],
    ['des rangs tricotés négatifs', { done: -1 }],
    ['des rangs tricotés démesurés', { done: 10_000_000 }],
    ['une case hors grille', { marks: { '9,1': MARK_COLORS[0] } }],
    ['une couleur hors palette', { marks: { '1,1': 'url(http://x)' } }],
    ['des lignes de colonnes en nombre faux', { columnCuts: [0.5] }],
    ['des lignes dans le désordre', { rowCuts: [0.6, 0.4, 0.8, 0.9, 0.95, 0.97, 0.98] }],
    ['des lignes qui ne sont pas des nombres', { columnCuts: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }],
  ])('refuse %s', (_name, change) => {
    expect(failure(envelope({ projects: [withBadGrid(change)] }))).toMatch(/Projet 1/)
  })

  it('relit les lignes déplacées d’une grille (colonnes et rangs), et une grille sans elles reste régulière', () => {
    const cut = createPageGrid({ id: 'c', name: 'Dessus du pied', documentId: 'd1', page: 6, box, columns: 4, rows: 3, columnCuts: [0.2, 0.5, 0.9], rowCuts: [0.3, 0.7] })
    const project = addPageGrid(withGrids, cut, 6000)
    const parsed = parseBackup(serializeBackup([project], 7000))
    expect(parsed).toEqual({ ok: true, projects: [project], documents: [], clips: [], strokes: [] })
    if (!parsed.ok) throw new Error('relecture')
    const [first, , third] = parsed.projects[0]?.pageGrids ?? []
    expect(first).not.toHaveProperty('columnCuts')
    expect(third).toMatchObject({ columnCuts: [0.2, 0.5, 0.9], rowCuts: [0.3, 0.7] })
  })

  it('refuse deux grilles de même identifiant', () => {
    const bad = { ...withGrids, pageGrids: [gridA, { ...gridB, id: 'a' }] }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it('refuse une grille suivie qui n’existe pas, ou des grilles sans grille suivie', () => {
    expect(failure(envelope({ projects: [{ ...withGrids, activeGridId: 'zzz' }] }))).toMatch(/Projet 1/)
    const { activeGridId, ...without } = withGrids
    void activeGridId
    expect(failure(envelope({ projects: [without] }))).toMatch(/Projet 1/)
  })

  it('refuse une grille suivie dont les colonnes ne sont pas celles du suivi', () => {
    const bad = { ...withGrids, tracker: { ...withGrids.tracker, totalStitches: 3, stitch: 1 } }
    expect(failure(envelope({ projects: [bad] }))).toMatch(/Projet 1/)
  })

  it('range l’ancienne grille unique (sauvegardes v3) dans la liste, suivie', () => {
    const { pageGrids, activeGridId, ...rest } = addPageGrid(start, gridA, 2000)
    void pageGrids
    void activeGridId
    const legacy = { ...rest, pageGrid: { documentId: 'd1', page: 4, box, columns: 10, rows: 8 } }
    const parsed = parseBackup(envelope({ version: 3, projects: [legacy] }))
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.projects[0]).not.toHaveProperty('pageGrid')
    expect(parsed.projects[0]?.pageGrids).toMatchObject([{ name: 'Grille 1', documentId: 'd1', page: 4, columns: 10, rows: 8, done: 0 }])
    expect(parsed.projects[0]?.activeGridId).toBe(parsed.projects[0]?.pageGrids?.[0]?.id)
  })

  it('donne une place aux grilles d’une sauvegarde v4 : la suivie garde son rang, les autres repartent de 0', () => {
    const old = {
      ...withGrids,
      tracker: { ...withGrids.tracker, row: 20 },
      pageGrids: withGrids.pageGrids?.map((grid) => {
        const stored: Record<string, unknown> = { ...grid, startRow: grid.id === 'a' ? 13 : 5 }
        delete stored.done
        return stored
      }),
    }
    const parsed = parseBackup(envelope({ version: 4, projects: [old] }))
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.projects[0]?.pageGrids?.map((grid) => grid.done)).toEqual([7, 0])
    expect(parsed.projects[0]?.pageGrids?.[0]).not.toHaveProperty('startRow')
  })
})

describe('sauvegarde v5 : grilles liées, compteurs liés, curseur et couleurs (rien n’est perdu à l’aller-retour)', () => {
  const box = { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }
  const grid =(id: string) => createPageGrid({ id, name: id, documentId: 'd1', page: 1, box, columns: 10, rows: 8 })
  const rich = (() => {
    let project = createWrittenProject({ id: 'w1', name: 'Pull', sections: [], now: 1000 })
    project = addPageGrid(addPageGrid(project, grid('a'), 2000), grid('b'), 2000)
    project = linkPageGrids(project, 'a', 'b', true, 2000)
    const events = [
      { type: 'ADD_COUNTER', counter: { id: 'm', name: 'Mailles', kind: 'manual', startRow: 1, value: 0 } },
      { type: 'ADD_COUNTER', counter: { id: 'r', name: 'Diminuer', kind: 'rule', startRow: 1, every: 6, times: 2, gridId: 'b' } },
      { type: 'LINK_COUNTERS', id: 'm', other: 'r', linked: true },
      { type: 'INCREMENT', id: 'm' },
      { type: 'NEXT_ROW' },
      { type: 'SET_COLUMN', stitch: 3, offset: 0.25 },
      { type: 'NEXT_ROW' },
      { type: 'PREV_ROW' },
    ] as const
    for (const event of events) project = trackProject(project, event, 3000)
    return {
      ...setMarkerStyle(project, { rowColor: '#112233', parity: true }, 4000),
      columnHidden: true,
      markOpacity: { '#ff6a00': 40 },
      markers: [{ id: 'mm', name: 'Jetés', color: '#ffc08a', symbolId: 'o', opacity: 60 }],
    }
  })()

  it('relit tout tel quel, y compris un rang de départ négatif et le journal des rangs', () => {
    expect(rich.tracker.counters[1]).toMatchObject({ startRow: -5 })
    expect(rich.tracker.trail).toEqual({ '1': { grids: ['a', 'b'], pushed: [], held: [] } })
    expect(rich.tracker.redo?.['2']).toMatchObject({ shown: ['a', 'b'] })
    expect(rich.tracker.taps).toEqual([{ step: 1, moved: ['m', 'r'] }])
    expect(parseBackup(serializeBackup([rich], 5000))).toEqual({ ok: true, projects: [rich], documents: [], clips: [], strokes: [] })
  })

  it.each([
    ['une couleur de marqueur qui n’est pas un code (url(…) = requête réseau)', { markerStyle: { ...rich.markerStyle, rowColor: 'url(http://x)' } }],
    ['une opacité de cases hors des bornes', { markOpacity: { '#ff6a00': 0 } }],
    ['une opacité pour ce qui n’est pas une couleur', { markOpacity: { 'url(#x)': 50 } }],
    ['une opacité de marqueur hors des bornes', { markers: [{ ...rich.markers[0], opacity: 500 }] }],
    ['un curseur hors de sa case',{ tracker: { ...rich.tracker, stitchOffset: 2 } }],
    ['un journal mal formé', { tracker: { ...rich.tracker, trail: { '1': { grids: 'a' } } } }],
    ['des milliers de compteurs (chaque rang les compare deux à deux)', { tracker: { ...rich.tracker, counters: Array.from({ length: 501 }, (_, i) => ({ id: `c${i}`, name: 'x', kind: 'manual', startRow: 1, value: 0 })) } }],
    ['un journal démesuré', { tracker: { ...rich.tracker, trail: Object.fromEntries(Array.from({ length: 20_001 }, (_, i) => [String(i), { grids: [], pushed: [], held: [] }])) } }],
    ['une ligne de journal démesurée', { tracker: { ...rich.tracker, trail: { '1': { grids: [], pushed: Array.from({ length: 501 }, () => 'x'), held: [] } } } }],
    ['une liste de gestes démesurée', { tracker: { ...rich.tracker, taps: Array.from({ length: 101 }, () => ({ step: 1, moved: [] })) } }],
    ['des centaines de grilles', { pageGrids: [...(rich.pageGrids ?? []), ...Array.from({ length: 199 }, (_, i) => ({ ...rich.pageGrids?.[1], id: `g${i}` }))] }],
  ])('refuse %s', (_name, change) => {
    expect(parseBackup(envelope({ projects: [{ ...rich, ...change }] })).ok).toBe(false)
  })
})

describe('patron écrit sans nombre de rangs', () => {
  const open = createWrittenProject({ id: 'w1', name: 'Chaussettes', sections: [], now: 1000 })

  it('relit un projet sans total de rangs (rien n’est perdu à l’aller-retour)', () => {
    const parsed = parseBackup(serializeBackup([open], 5000))
    expect(parsed).toEqual({ ok: true, projects: [open], documents: [], clips: [], strokes: [] })
    if (parsed.ok) expect(parsed.projects[0]?.tracker).not.toHaveProperty('totalRows')
  })

  it('accepte un rang aussi haut qu’on veut quand il n’y a pas de total', () => {
    const far = { ...open, tracker: { ...open.tracker, row: 5000 } }
    expect(parseBackup(envelope({ projects: [far] })).ok).toBe(true)
  })

  it('refuse des sections quand le projet n’a pas de total (elles ne totalisent rien)', () => {
    const bad = { ...open, sections: [{ id: 's1', name: 'x', rows: 5 }] }
    expect(parseBackup(envelope({ projects: [bad] })).ok).toBe(false)
  })
})

describe('lecture des PDF (page et capture regardées)', () => {
  const project = (reading: unknown) => ({ ...createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 }), reading })
  const failure = (text: string) => {
    const result = parseBackup(text)
    if (result.ok) throw new Error('un fichier invalide a été accepté')
    return result.error
  }

  it.each([{ documentId: 'd1', page: 4, clipId: 'c1' }, { documentId: 'd1', page: 1 }])('relit la lecture %j avec le projet', (reading) => {
    const saved = setReading(createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 }), reading, 2000)
    expect(parseBackup(serializeBackup([saved], 5000))).toEqual({ ok: true, projects: [saved], documents: [], clips: [], strokes: [] })
  })

  it.each([
    ['sans PDF', { documentId: '', page: 1 }],
    ['une page 0', { documentId: 'd1', page: 0 }],
    ['une page décimale', { documentId: 'd1', page: 1.5 }],
    ['une page démesurée', { documentId: 'd1', page: 10_001 }],
    ['une capture vide', { documentId: 'd1', page: 1, clipId: '' }],
  ])('refuse %s', (_name, reading) => {
    expect(failure(envelope({ projects: [project(reading)] }))).toMatch(/Projet 1/)
  })
})
