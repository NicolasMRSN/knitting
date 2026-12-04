import { describe, expect, it } from 'vitest'
import { createProject, createWrittenProject, mergeProjects, showsChart, touchProject, updateProject, type Project } from './project'

const make = (over: Partial<Project> = {}): Project => ({
  ...createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 }),
  ...over,
})

describe('createProject', () => {
  it('démarre au rang 1, sans compteur ni marqueur', () => {
    expect(createProject({ id: 'p1', name: 'Pull', totalRows: 48, totalStitches: 40, now: 1000 })).toEqual({
      id: 'p1',
      name: 'Pull',
      tracker: { row: 1, stitch: 1, totalRows: 48, totalStitches: 40, counters: [] },
      markers: [],
      overrides: {},
      showRunCounts: true,
      rowMode: 'band',
      createdAt: 1000,
      updatedAt: 1000,
    })
  })

  it('nettoie le nom et en propose un par défaut', () => {
    expect(createProject({ id: 'p', name: '  Bonnet  ', totalRows: 1, totalStitches: 1, now: 0 }).name).toBe('Bonnet')
    expect(createProject({ id: 'p', name: '   ', totalRows: 1, totalStitches: 1, now: 0 }).name).toBe('Mon projet')
  })

  it('refuse un identifiant vide', () => {
    expect(() => createProject({ id: '', name: 'x', totalRows: 1, totalStitches: 1, now: 0 })).toThrow(RangeError)
  })

  it('refuse une grille vide (règle du moteur de compteurs)', () => {
    expect(() => createProject({ id: 'p', name: 'x', totalRows: 0, totalStitches: 1, now: 0 })).toThrow(RangeError)
  })
})

describe('updateProject', () => {
  it('applique les changements et date la modification', () => {
    const project = make()
    const tracker = { ...project.tracker, row: 5 }
    const next = updateProject(project, { tracker, rowMode: 'inverted' }, 2000)
    expect(next).toEqual({ ...project, tracker, rowMode: 'inverted', updatedAt: 2000 })
    expect(project.updatedAt).toBe(1000) // l'original ne change pas
  })

  it("renvoie le même projet quand rien ne change (pas d'écriture inutile)", () => {
    const project = make()
    expect(updateProject(project, { tracker: project.tracker, showRunCounts: true }, 2000)).toBe(project)
    expect(updateProject(project, {}, 2000)).toBe(project)
  })

  it('renomme avec le même nettoyage que la création', () => {
    const project = make()
    expect(updateProject(project, { name: '  Cardigan ' }, 2000).name).toBe('Cardigan')
    expect(updateProject(project, { name: '   ' }, 2000)).toBe(project)
  })

  it('ne remonte jamais la date de dernière modification', () => {
    const project = make({ updatedAt: 5000 })
    expect(updateProject(project, { showRunCounts: false }, 3000).updatedAt).toBe(5000)
  })
})

describe('mergeProjects (ADR-0005 : dernier updatedAt gagnant)', () => {
  it('ajoute les projets inconnus', () => {
    const result = mergeProjects([], [make()])
    expect(result.projects).toEqual([make()])
    expect(result).toMatchObject({ added: 1, updated: 0, kept: 0 })
  })

  it("remplace un projet local plus ancien par l'importé", () => {
    const local = make({ updatedAt: 1000 })
    const incoming = make({ updatedAt: 2000, name: 'Pull v2' })
    const result = mergeProjects([local], [incoming])
    expect(result.projects).toEqual([incoming])
    expect(result).toMatchObject({ added: 0, updated: 1, kept: 0 })
  })

  it('garde le local quand il est plus récent ou égal', () => {
    const local = make({ updatedAt: 2000 })
    expect(mergeProjects([local], [make({ updatedAt: 1000 })]).projects).toEqual([local])
    const tie = mergeProjects([local], [make({ updatedAt: 2000, name: 'autre' })])
    expect(tie.projects).toEqual([local])
    expect(tie.kept).toBe(1)
  })

  it('liste les projets à écrire : seulement les ajoutés et les mis à jour', () => {
    const stale = make({ id: 'p1', updatedAt: 1000 })
    const fresh = make({ id: 'p2', updatedAt: 5000 })
    const result = mergeProjects(
      [stale, fresh],
      [make({ id: 'p1', updatedAt: 2000 }), make({ id: 'p2', updatedAt: 10 }), make({ id: 'p3' })],
    )
    expect(result.changed.map((project) => project.id)).toEqual(['p1', 'p3'])
    expect(mergeProjects([stale], [make({ id: 'p1', updatedAt: 10 })]).changed).toEqual([])
  })

  it('conserve les projets locaux absents du fichier importé', () => {
    const other = make({ id: 'p2' })
    expect(mergeProjects([other], [make()]).projects).toHaveLength(2)
  })

  it('ne modifie pas ses arguments', () => {
    const local = [make()]
    mergeProjects(local, [make({ updatedAt: 9999 })])
    expect(local[0]?.updatedAt).toBe(1000)
  })
})

describe('createWrittenProject (patron écrit, sans grille)', () => {
  const sections = [
    { id: 's1', name: 'Bas devant', rows: 20 },
    { id: 's2', name: 'Corps', rows: 100 },
  ]
  const written = () => createWrittenProject({ id: 'w1', name: 'Pull', sections, now: 1000 })

  it('suit un seul rang sur la somme des sections, sans grille', () => {
    const project = written()
    expect(project.tracker).toMatchObject({ row: 1, totalRows: 120, counters: [] })
    expect(project.sections).toEqual(sections)
    expect(project.hasChart).toBe(false)
    expect(showsChart(project)).toBe(false)
  })

  it('refuse un patron sans section (rien à suivre)', () => {
    expect(() => createWrittenProject({ id: 'w1', name: 'Pull', sections: [], now: 0 })).toThrow(RangeError)
  })

  it('refuse un identifiant de section en double', () => {
    const twice = [...sections, ...sections]
    expect(() => createWrittenProject({ id: 'w1', name: 'Pull', sections: twice, now: 0 })).toThrow(RangeError)
  })

  it('applique les mêmes règles de nom et d’identifiant que createProject', () => {
    expect(createWrittenProject({ id: 'w1', name: '  ', sections, now: 0 }).name).toBe('Mon projet')
    expect(() => createWrittenProject({ id: '', name: 'x', sections, now: 0 })).toThrow(RangeError)
  })
})

describe('createWrittenProject — taille maximale', () => {
  it('refuse un total de rangs que la sauvegarde ne saurait relire', () => {
    const half = (id: string) => ({ id, name: id, rows: 6000 })
    expect(() => createWrittenProject({ id: 'p', name: 'Trop', sections: [half('a'), half('b')], now: 1 })).toThrow(RangeError)
  })
})

describe('showsChart', () => {
  it('affiche la grille pour un projet créé avant les patrons écrits (champ absent)', () => {
    expect(showsChart(make())).toBe(true)
  })
})

describe('touchProject', () => {
  it('marque le projet comme le dernier utilisé, sans toucher au reste', () => {
    const project = make({ updatedAt: 1000 })
    expect(touchProject(project, 5000)).toEqual({ ...project, updatedAt: 5000 })
  })

  it('ne recule jamais la date, et rend le même projet quand rien ne change', () => {
    const project = make({ updatedAt: 9000 })
    expect(touchProject(project, 5000)).toBe(project)
  })
})
