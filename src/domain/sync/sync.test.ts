import { describe, expect, it } from 'vitest'
import {
  backupFileName,
  checkRemoteName,
  daysSinceBackup,
  isBackupName,
  isPdfName,
  listBackups,
  listPdfs,
  needsBackupReminder,
  SyncError,
  type RemoteFile,
} from './index'

describe('checkRemoteName', () => {
  it.each(['sauvegarde.json', 'Pull à torsades (v2).json', 'a'.repeat(200)])('accepte %s', (name) => {
    expect(checkRemoteName(name)).toBe(name)
  })

  it.each(['', '.', '..', 'a/b.json', '../x', 'a\b', 'a\u0000b', 'a\nb', 'a'.repeat(201)])('refuse %j', (name) => {
    expect(() => checkRemoteName(name)).toThrow(SyncError)
    try {
      checkRemoteName(name)
    } catch (error) {
      expect(error).toMatchObject({ failure: 'invalid-name' })
    }
  })
})

describe('noms de sauvegarde', () => {
  it('nomme la sauvegarde du jour, en UTC, sans caractère à risque', () => {
    expect(backupFileName(Date.UTC(2026, 11, 4, 23, 59))).toBe('knitting-sauvegarde-2026-12-04.json')
  })

  it.each(['knitting-sauvegarde-2026-12-04.json', 'knitting-sauvegarde-2026-12-04 (2).json'])('reconnaît %s', (name) => {
    expect(isBackupName(name)).toBe(true)
  })

  it.each(['notes.json', 'knitting-sauvegarde-2026-12-04.pdf', 'Knitting-sauvegarde.json', 'xknitting-sauvegarde-1.json'])('ignore %s', (name) => {
    expect(isBackupName(name)).toBe(false)
  })

  it.each(['patron.pdf', 'PATRON.PDF', 'Pull à torsades.Pdf'])('reconnaît le PDF %s', (name) => {
    expect(isPdfName(name)).toBe(true)
  })

  it.each(['patron.pdf.json', 'pdf', 'patron.png'])('ignore %s', (name) => {
    expect(isPdfName(name)).toBe(false)
  })
})

describe('listBackups / listPdfs', () => {
  const file = (name: string, modifiedAt: number, size = 10): RemoteFile => ({ name, size, modifiedAt })

  it('garde les sauvegardes, la plus récente d’abord', () => {
    const files = [file('knitting-sauvegarde-1.json', 1), file('patron.pdf', 5), file('knitting-sauvegarde-2.json', 9)]
    expect(listBackups(files).map((f) => f.name)).toEqual(['knitting-sauvegarde-2.json', 'knitting-sauvegarde-1.json'])
  })

  it('garde les PDF, par nom', () => {
    const files = [file('b.pdf', 1), file('a.PDF', 2), file('notes.json', 3)]
    expect(listPdfs(files).map((f) => f.name)).toEqual(['a.PDF', 'b.pdf'])
  })

  it('ne modifie pas la liste reçue', () => {
    const files = [file('knitting-sauvegarde-1.json', 1), file('knitting-sauvegarde-2.json', 9)]
    listBackups(files)
    expect(files.map((f) => f.name)).toEqual(['knitting-sauvegarde-1.json', 'knitting-sauvegarde-2.json'])
  })
})

describe('rappel de sauvegarde', () => {
  const DAY = 24 * 60 * 60 * 1000

  it('compte les jours entiers depuis la dernière sauvegarde', () => {
    expect(daysSinceBackup(0, 3 * DAY + 5)).toBe(3)
    expect(daysSinceBackup(10, 10)).toBe(0)
  })

  it('ne devient pas négatif si l’horloge recule', () => {
    expect(daysSinceBackup(5 * DAY, DAY)).toBe(0)
  })

  it('rappelle à partir de 14 jours, et dès le début si rien n’a jamais été sauvegardé', () => {
    expect(needsBackupReminder(0, 13 * DAY + 1)).toBe(false)
    expect(needsBackupReminder(0, 14 * DAY)).toBe(true)
    expect(needsBackupReminder(null, 1)).toBe(true)
  })
})
