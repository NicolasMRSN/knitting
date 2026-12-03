import { describe, expect, it } from 'vitest'
import { createProject, type Project } from '../domain/projects'
import { BACKUP_FORMAT, BACKUP_VERSION, MAX_BACKUP_CHARS, parseBackup, serializeBackup } from './backup'

const base = createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })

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
    expect(parseBackup(text)).toEqual({ ok: true, projects: [full, other] })
  })

  it("marque le fichier : format, version et date d'export", () => {
    const parsed = JSON.parse(serializeBackup([base], 5000))
    expect(parsed).toMatchObject({ format: 'knitting-backup', version: 1, exportedAt: 5000 })
  })

  it('exporte une liste vide sans erreur', () => {
    expect(parseBackup(serializeBackup([], 1))).toEqual({ ok: true, projects: [] })
  })

  it('accepte un compteur créé avant le premier rang (startRow = 0)', () => {
    const early: Project = {
      ...base,
      tracker: { ...base.tracker, counters: [{ id: 'c0', name: 'Dès le début', kind: 'manual', startRow: 0, value: 0 }] },
    }
    expect(parseBackup(serializeBackup([early], 1))).toEqual({ ok: true, projects: [early] })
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
