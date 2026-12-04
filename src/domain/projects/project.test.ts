import { describe, expect, it } from 'vitest'
import { createPageGrid } from '../pagegrid'
import { createProject, createWrittenProject, editWrittenProject, mergeProjects, setPageGrid, setReading, showsChart, touchProject, updateProject, type Project } from './project'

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

describe('editWrittenProject (modifier un patron écrit)', () => {
  const sections = [
    { id: 's1', name: 'Bas devant', rows: 20 },
    { id: 's2', name: 'Corps', rows: 100 },
  ]
  const written = (row = 1) => {
    const base = createWrittenProject({ id: 'w1', name: 'Pull', sections, now: 1000 })
    return { ...base, tracker: { ...base.tracker, row, stitch: 1 } }
  }

  it('renomme le projet et les sections, et recalcule le total, sans bouger le rang', () => {
    const edited = editWrittenProject(
      written(30),
      { name: ' Pull Skratstillet ', sections: [{ id: 's1', name: 'Bas', rows: 25 }, sections[1] as (typeof sections)[number]] },
      5000,
    )
    expect(edited.name).toBe('Pull Skratstillet')
    expect(edited.sections?.map((section) => section.name)).toEqual(['Bas', 'Corps'])
    expect(edited.tracker).toMatchObject({ row: 30, totalRows: 125 })
    expect(edited.updatedAt).toBe(5000)
  })

  it('garde les compteurs et le reste du projet', () => {
    const base = written()
    const counter = { id: 'c1', kind: 'manual' as const, name: 'Torsades', startRow: 1, value: 3 }
    const project = { ...base, tracker: { ...base.tracker, counters: [counter] } }
    const edited = editWrittenProject(project, { name: 'Pull', sections: [{ id: 's9', name: 'Tout', rows: 50 }] }, 2000)
    expect(edited.tracker.counters).toEqual([counter])
    expect(edited.id).toBe('w1')
    expect(edited.hasChart).toBe(false)
  })

  it('ramène le rang sur le dernier quand on raccourcit le patron en dessous', () => {
    const edited = editWrittenProject(written(110), { name: 'Pull', sections: [{ id: 's1', name: 'Tout', rows: 40 }] }, 2000)
    expect(edited.tracker).toMatchObject({ row: 40, totalRows: 40 })
  })

  it('rend le même projet quand rien ne change, et ne recule jamais la date', () => {
    const project = written()
    expect(editWrittenProject(project, { name: 'Pull', sections }, 5000)).toBe(project)
    const renamed = editWrittenProject({ ...project, updatedAt: 9000 }, { name: 'Autre', sections }, 5000)
    expect(renamed.updatedAt).toBe(9000)
  })

  it('voit un changement qui ne touche qu’une section, ni le nom ni le total', () => {
    const renamed = [{ id: 's1', name: 'Bas', rows: 20 }, sections[1] as (typeof sections)[number]]
    const edited = editWrittenProject(written(), { name: 'Pull', sections: renamed }, 3000)
    expect(edited.sections?.[0]?.name).toBe('Bas')
    expect(edited.updatedAt).toBe(3000)
  })

  it('garde l’ancien nom quand le nouveau est vide', () => {
    expect(editWrittenProject(written(), { name: '   ', sections }, 2000).name).toBe('Pull')
  })

  it('refuse un patron sans section, des identifiants en double ou un total trop grand', () => {
    expect(() => editWrittenProject(written(), { name: 'Pull', sections: [] }, 2000)).toThrow(RangeError)
    expect(() => editWrittenProject(written(), { name: 'Pull', sections: [...sections, ...sections] }, 2000)).toThrow(RangeError)
    const half = (id: string) => ({ id, name: id, rows: 6000 })
    expect(() => editWrittenProject(written(), { name: 'Pull', sections: [half('a'), half('b')] }, 2000)).toThrow(RangeError)
  })

  it('accepte un patron écrit dont les sections n’ont pas été enregistrées', () => {
    const bare = { ...createProject({ id: 'w2', name: 'Sans', totalRows: 120, totalStitches: 1, now: 1000 }), hasChart: false }
    const edited = editWrittenProject(bare, { name: 'Sans', sections }, 2000)
    expect(edited.sections).toEqual(sections)
    expect(edited.tracker.totalRows).toBe(120)
  })

  it('refuse un projet avec grille : ses rangs viennent de la grille, pas de sections', () => {
    expect(() => editWrittenProject(make(), { name: 'x', sections }, 2000)).toThrow(RangeError)
  })
})

describe('setPageGrid (grille repérée sur le PDF)', () => {
  const sections = [{ id: 's1', name: 'Tout', rows: 120 }]
  const grid = createPageGrid({ documentId: 'd1', page: 4, box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }, columns: 10, rows: 8 })
  const written = () => createWrittenProject({ id: 'w1', name: 'Pull', sections, now: 1000 })

  it('rattache la grille au projet et donne au suivi autant de colonnes qu’elle en a', () => {
    const project = setPageGrid(written(), grid, 5000)
    expect(project.pageGrid).toEqual(grid)
    expect(project.tracker).toMatchObject({ totalStitches: 10, stitch: 1, row: 1 })
    expect(project.updatedAt).toBe(5000)
  })

  it('ramène la colonne marquée quand la grille a moins de colonnes', () => {
    const base = setPageGrid(written(), grid, 2000)
    const marked = { ...base, tracker: { ...base.tracker, stitch: 9 } }
    const narrower = createPageGrid({ ...grid, columns: 4 })
    expect(setPageGrid(marked, narrower, 3000).tracker).toMatchObject({ totalStitches: 4, stitch: 4 })
  })

  it('retire la grille : une seule colonne, comme avant', () => {
    const withGrid = setPageGrid(written(), grid, 2000)
    const removed = setPageGrid(withGrid, null, 3000)
    expect(removed).not.toHaveProperty('pageGrid')
    expect(removed.tracker).toMatchObject({ totalStitches: 1, stitch: 1 })
  })

  it('rend le même projet quand rien ne change', () => {
    const project = written()
    expect(setPageGrid(project, null, 5000)).toBe(project)
    const withGrid = setPageGrid(project, grid, 5000)
    expect(setPageGrid(withGrid, { ...grid }, 6000)).toBe(withGrid)
  })

  it('garde le rang, les compteurs et les sections, et ne recule jamais la date', () => {
    const base = written()
    const counter = { id: 'c1', kind: 'manual' as const, name: 'Torsades', startRow: 1, value: 2 }
    const project = { ...base, updatedAt: 9000, tracker: { ...base.tracker, row: 33, counters: [counter] } }
    const edited = setPageGrid(project, grid, 5000)
    expect(edited.tracker).toMatchObject({ row: 33, counters: [counter] })
    expect(edited.sections).toEqual(sections)
    expect(edited.updatedAt).toBe(9000)
  })

  it('refuse un projet avec grille : il a déjà la sienne', () => {
    expect(() => setPageGrid(make(), grid, 2000)).toThrow(RangeError)
  })
})

describe('setReading (où l’on en est dans les PDF)', () => {
  it('retient le PDF, la page et la capture regardés, et date le changement', () => {
    const project = setReading(make(), { documentId: 'd1', page: 4, clipId: 'c1' }, 5000)
    expect(project.reading).toEqual({ documentId: 'd1', page: 4, clipId: 'c1' })
    expect(project.updatedAt).toBe(5000)
  })

  it('n’écrit pas de capture quand on regarde la page entière', () => {
    const project = setReading(make(), { documentId: 'd1', page: 2 }, 5000)
    expect(project.reading).toEqual({ documentId: 'd1', page: 2 })
    expect(project.reading).not.toHaveProperty('clipId')
  })

  it('rend le même projet quand rien ne change', () => {
    const project = setReading(make(), { documentId: 'd1', page: 2 }, 5000)
    expect(setReading(project, { documentId: 'd1', page: 2 }, 6000)).toBe(project)
    expect(setReading(make(), null, 6000)).toStrictEqual(make())
  })

  it('oublie la lecture avec null, sans reculer la date', () => {
    const project = { ...setReading(make(), { documentId: 'd1', page: 2 }, 5000), updatedAt: 9000 }
    const forgotten = setReading(project, null, 6000)
    expect(forgotten).not.toHaveProperty('reading')
    expect(forgotten.updatedAt).toBe(9000)
  })

  it('refuse une page ou un PDF invalide', () => {
    expect(() => setReading(make(), { documentId: '', page: 1 }, 1)).toThrow(RangeError)
    expect(() => setReading(make(), { documentId: 'd1', page: 0 }, 1)).toThrow(RangeError)
    expect(() => setReading(make(), { documentId: 'd1', page: 1.5 }, 1)).toThrow(RangeError)
    expect(() => setReading(make(), { documentId: 'd1', page: 1, clipId: '' }, 1)).toThrow(RangeError)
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
