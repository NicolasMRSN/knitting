import { describe, expect, it } from 'vitest'
import { createPageGrid, MARK_COLORS } from '../pagegrid'
import {
  activeGrid,
  addPageGrid,
  clearGridMarks,
  createProject,
  createWrittenProject,
  editWrittenProject,
  followPageGrid,
  linkPageGrids,
  mergeProjects,
  migrateProject,
  removeDocumentGrids,
  removePageGrid,
  setPageGridDone,
  setReading,
  shownGridIds,
  showsChart,
  paintGridMarks,
  toggleGridMark,
  touchProject,
  trackProject,
  updatePageGrid,
  updateProject,
  type Project,
} from './project'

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

  it('masque le marqueur de colonne, et le remet', () => {
    const hidden = updateProject(make(), { columnHidden: true }, 2000)
    expect(hidden).toMatchObject({ columnHidden: true, updatedAt: 2000 })
    expect(updateProject(hidden, { columnHidden: false }, 3000).columnHidden).toBe(false)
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

  it('accepte un patron sans section : le rang se compte sans fin', () => {
    const open = createWrittenProject({ id: 'w1', name: 'Chaussettes', sections: [], now: 0 })
    expect(open.tracker).toMatchObject({ row: 1, totalStitches: 1, counters: [] })
    expect('totalRows' in open.tracker).toBe(false)
    expect(open.hasChart).toBe(false)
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

  it('retire le total quand on enlève les sections : le rang ne bouge pas et n\'a plus de fin', () => {
    const edited = editWrittenProject(written(30), { name: 'Pull', sections: [] }, 2000)
    expect(edited.tracker.row).toBe(30)
    expect('totalRows' in edited.tracker).toBe(false)
    expect(edited.sections).toEqual([])
  })

  it('donne un total à un patron qui n\'en avait pas', () => {
    const open = createWrittenProject({ id: 'w3', name: 'Ouvert', sections: [], now: 1000 })
    const edited = editWrittenProject(open, { name: 'Ouvert', sections }, 2000)
    expect(edited.tracker.totalRows).toBe(120)
  })

  it('refuse des identifiants en double ou un total trop grand', () => {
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

describe('grilles repérées sur le PDF (plusieurs par projet)', () => {
  const sections = [{ id: 's1', name: 'Tout', rows: 120 }]
  const [orange, green] = MARK_COLORS as readonly string[]
  const gridOf = (id: string, over: Partial<Parameters<typeof createPageGrid>[0]> = {}) =>
    createPageGrid({ id, name: `Grille ${id}`, documentId: 'd1', page: 4, box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }, columns: 10, rows: 8, ...over })
  const written = () => createWrittenProject({ id: 'w1', name: 'Pull', sections, now: 1000 })
  const two = () => addPageGrid(addPageGrid(written(), gridOf('a'), 2000), gridOf('b', { columns: 6, rows: 4, page: 5 }), 3000)

  describe('addPageGrid', () => {
    it('rattache la première grille, la suit, et donne au suivi autant de colonnes qu’elle en a', () => {
      const project = addPageGrid(written(), gridOf('a'), 5000)
      expect(project.pageGrids).toEqual([gridOf('a')])
      expect(project.activeGridId).toBe('a')
      expect(activeGrid(project)).toEqual(gridOf('a'))
      expect(project.tracker).toMatchObject({ totalStitches: 10, stitch: 1, row: 1 })
      expect(project.updatedAt).toBe(5000)
    })

    it('ajoute une autre grille sans changer celle qui est suivie ni les colonnes', () => {
      const project = two()
      expect(project.pageGrids?.map((grid) => grid.id)).toEqual(['a', 'b'])
      expect(project.activeGridId).toBe('a')
      expect(project.tracker.totalStitches).toBe(10)
    })

    it('refuse un identifiant déjà pris et un projet à grille d’exemple', () => {
      expect(() => addPageGrid(two(), gridOf('a'), 4000)).toThrow(RangeError)
      expect(() => addPageGrid(make(), gridOf('a'), 2000)).toThrow(RangeError)
    })
  })

  describe('followPageGrid', () => {
    it('suit une autre grille : elle garde sa place, ses colonnes deviennent celles du suivi', () => {
      const base = setPageGridDone(two(), 'b', 3, 3500)
      const at = { ...base, tracker: { ...base.tracker, row: 17, stitch: 9 } }
      const followed = followPageGrid(at, 'b', 4000)
      expect(followed.activeGridId).toBe('b')
      expect(followed.pageGrids?.map((grid) => grid.done)).toEqual([0, 3])
      expect(followed.tracker).toMatchObject({ row: 17, totalStitches: 6, stitch: 6 })
    })

    it('rend le même projet quand la grille est déjà suivie, et refuse une grille inconnue', () => {
      const project = two()
      expect(followPageGrid(project, 'a', 4000)).toBe(project)
      expect(() => followPageGrid(project, 'zzz', 4000)).toThrow(RangeError)
    })
  })

  describe('trackProject : un rang avance la grille suivie et celles qui se tricotent en même temps', () => {
    const next = { type: 'NEXT_ROW' } as const
    const prev = { type: 'PREV_ROW' } as const
    const done = (project: Project) => project.pageGrids?.map((grid) => grid.done)
    const rows = (project: Project, count: number) =>
      Array.from({ length: count }).reduce<Project>((current) => trackProject(current, next, 6000), project)

    it('grilles liées : un appui fait avancer chacune et ne compte qu’un rang (retour QA)', () => {
      const linked = linkPageGrids(two(), 'a', 'b', true, 4000)
      const after = rows(linked, 10)
      expect(after.tracker.row).toBe(11)
      expect(done(after)).toEqual([10, 10])
    })

    it('grilles l’une après l’autre : seule la grille suivie avance, l’autre reprend où elle en était', () => {
      const onA = rows(two(), 3)
      const onB = rows(followPageGrid(onA, 'b', 6100), 2)
      const back = followPageGrid(onB, 'a', 6200)
      expect(done(back)).toEqual([3, 2])
      expect(back.tracker.row).toBe(6)
    })

    it('rang précédent défait le dernier rang sur les grilles où il avait été tricoté', () => {
      const project = rows(two(), 1)
      const elsewhere = followPageGrid(project, 'b', 6100)
      const undone = trackProject(elsewhere, prev, 6200)
      expect(done(undone)).toEqual([0, 0])
      expect(undone.tracker.row).toBe(1)
    })

    it('ne descend jamais sous 0 rang tricoté, et ne change rien au premier rang', () => {
      const project = two()
      expect(trackProject(project, prev, 9000)).toBe(project)
      const older = { ...project, tracker: { ...project.tracker, row: 4 } }
      expect(done(trackProject(older, prev, 9000))).toEqual([0, 0])
    })

    it('une grille ajoutée en cours de route ne gagne pas de rang avec « − » puis « + »', () => {
      const late = addPageGrid(rows(written(), 9), gridOf('a'), 7000)
      const again = trackProject(trackProject(late, prev, 7100), next, 7200)
      expect(done(again)).toEqual([0])
      expect(again.tracker.row).toBe(late.tracker.row)
    })

    it('une grille remise à 0 à la main ne regagne pas le rang qu’on défait puis refait', () => {
      const corrected = setPageGridDone(rows(two(), 2), 'a', 0, 7000)
      expect(done(trackProject(trackProject(corrected, prev, 7100), next, 7200))).toEqual([0, 0])
    })

    it('passe les autres événements au moteur, et date le changement', () => {
      const moved = trackProject(two(), { type: 'SET_COLUMN', stitch: 4, offset: 0.1 }, 9000)
      expect(moved.tracker).toMatchObject({ stitch: 4, stitchOffset: 0.1 })
      expect(moved.updatedAt).toBe(9000)
    })

    it('un projet sans grille compte ses rangs comme avant', () => {
      const project = trackProject(written(), next, 9000)
      expect(project.tracker.row).toBe(2)
      expect(project.tracker).not.toHaveProperty('trail')
    })
  })

  describe('linkPageGrids et setPageGridDone', () => {
    it('lie puis délie deux grilles', () => {
      const linked = linkPageGrids(two(), 'a', 'b', true, 4000)
      expect(shownGridIds(linked)).toEqual(['a', 'b'])
      expect(linked.updatedAt).toBe(4000)
      const apart = linkPageGrids(linked, 'a', 'b', false, 5000)
      expect(shownGridIds(apart)).toEqual(['a'])
      expect(linkPageGrids(apart, 'a', 'b', false, 6000)).toBe(apart)
    })

    it('corrige la place d’une grille sans toucher au rang du projet', () => {
      const corrected = setPageGridDone(two(), 'b', 7, 5000)
      expect(corrected.pageGrids?.map((grid) => grid.done)).toEqual([0, 7])
      expect(corrected.tracker.row).toBe(1)
      expect(setPageGridDone(corrected, 'b', 7, 6000)).toBe(corrected)
      expect(setPageGridDone(corrected, 'b', -2, 6000).pageGrids?.[1]?.done).toBe(0)
      expect(() => setPageGridDone(corrected, 'zzz', 1, 6000)).toThrow(RangeError)
    })

    it('retirer une grille rend ses compteurs à tout le projet et défait un groupe d’une seule', () => {
      const linked = linkPageGrids(two(), 'a', 'b', true, 4000)
      const counting = trackProject(linked, { type: 'ADD_COUNTER', counter: { id: 'c', name: 'x', kind: 'follow', startRow: 1, gridId: 'b' } }, 4500)
      const removed = removePageGrid(counting, 'b', 5000)
      expect(removed.pageGrids?.[0]).not.toHaveProperty('link')
      expect(removed.tracker.counters[0]).not.toHaveProperty('gridId')
      const last = removePageGrid(removed, 'a', 6000)
      expect(last.tracker.counters).toHaveLength(1)
    })
  })

  describe('paintGridMarks', () => {
    it('colore d’un coup les cases proposées, sans toucher aux autres', () => {
      const colored = toggleGridMark(two(), 'a', 1, 1, orange as string, 4000)
      const painted = paintGridMarks(colored, 'a', ['2,2', '3,4'], orange as string, 5000)
      expect(painted.pageGrids?.[0]?.marks).toEqual({ '1,1': orange, '2,2': orange, '3,4': orange })
      expect(painted.updatedAt).toBe(5000)
    })

    it('refuse une case hors grille, une grille inconnue ou une couleur hors palette', () => {
      expect(() => paintGridMarks(two(), 'a', ['99,1'], orange as string, 5000)).toThrow(RangeError)
      expect(() => paintGridMarks(two(), 'zzz', ['1,1'], orange as string, 5000)).toThrow(RangeError)
      expect(() => paintGridMarks(two(), 'a', ['1,1'], 'rouge', 5000)).toThrow(RangeError)
    })
  })

  describe('updatePageGrid', () => {
    it('renomme une grille', () => {
      const renamed = updatePageGrid(two(), 'b', { name: '  Talon ' }, 5000)
      expect(renamed.pageGrids?.find((grid) => grid.id === 'b')?.name).toBe('Talon')
      expect(renamed.updatedAt).toBe(5000)
    })

    it('ramène la colonne marquée quand la grille suivie a moins de colonnes', () => {
      const base = two()
      const marked = { ...base, tracker: { ...base.tracker, stitch: 9 } }
      expect(updatePageGrid(marked, 'a', { columns: 4 }, 5000).tracker).toMatchObject({ totalStitches: 4, stitch: 4 })
    })

    it('ne touche pas aux colonnes du suivi quand la grille modifiée n’est pas suivie', () => {
      expect(updatePageGrid(two(), 'b', { columns: 3 }, 5000).tracker.totalStitches).toBe(10)
    })

    it('oublie les cases colorées qui sortent d’une grille réduite', () => {
      const colored = toggleGridMark(two(), 'a', 8, 10, orange as string, 4000)
      const kept = toggleGridMark(colored, 'a', 1, 1, orange as string, 4500)
      const smaller = updatePageGrid(kept, 'a', { columns: 5, rows: 4 }, 5000)
      expect(smaller.pageGrids?.[0]?.marks).toEqual({ '1,1': orange })
    })

    it('retient des lignes déplacées, les garde en renommant, et les oublie quand la forme est refaite sans elles', () => {
      const shaped = updatePageGrid(two(), 'a', { box: two().pageGrids?.[0]?.box as never, columns: 10, rows: 8, columnCuts: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((cut) => cut * 0.99) }, 5000)
      expect(shaped.pageGrids?.[0]?.columnCuts).toHaveLength(9)
      const renamed = updatePageGrid(shaped, 'a', { name: 'Talon' }, 6000)
      expect(renamed.pageGrids?.[0]?.columnCuts).toHaveLength(9)
      const reshaped = updatePageGrid(renamed, 'a', { box: renamed.pageGrids?.[0]?.box as never, columns: 10, rows: 8 }, 7000)
      expect(reshaped.pageGrids?.[0]).not.toHaveProperty('columnCuts')
    })

    it('prend les cases colorées remises par la correction (une colonne ajoutée ou retirée les décale)', () => {
      const colored = toggleGridMark(two(), 'a', 1, 1, orange as string, 4000)
      const shifted = updatePageGrid(colored, 'a', { columns: 11, marks: { '1,2': orange as string } }, 5000)
      expect(shifted.pageGrids?.[0]?.marks).toEqual({ '1,2': orange })
    })

    it('rend le même projet quand rien ne change, et refuse une grille inconnue', () => {
      const project = two()
      expect(updatePageGrid(project, 'a', { name: 'Grille a' }, 9000)).toBe(project)
      expect(() => updatePageGrid(project, 'zzz', { name: 'x' }, 9000)).toThrow(RangeError)
    })
  })

  describe('removePageGrid', () => {
    it('retire une grille non suivie sans toucher au suivi', () => {
      const removed = removePageGrid(two(), 'b', 5000)
      expect(removed.pageGrids?.map((grid) => grid.id)).toEqual(['a'])
      expect(removed.activeGridId).toBe('a')
      expect(removed.tracker.totalStitches).toBe(10)
    })

    it('passe le suivi à la grille restante quand on retire celle qui est suivie', () => {
      const removed = removePageGrid(two(), 'a', 5000)
      expect(removed.activeGridId).toBe('b')
      expect(removed.tracker.totalStitches).toBe(6)
    })

    it('retire la dernière grille : une seule colonne, comme avant', () => {
      const removed = removePageGrid(addPageGrid(written(), gridOf('a'), 2000), 'a', 3000)
      expect(removed).not.toHaveProperty('pageGrids')
      expect(removed).not.toHaveProperty('activeGridId')
      expect(removed.tracker).toMatchObject({ totalStitches: 1, stitch: 1 })
    })

    it('retirer la grille suivie passe à celle qui se tricotait avec elle, pas à la première venue', () => {
      const three = addPageGrid(two(), gridOf('c'), 4000)
      const linked = linkPageGrids(followPageGrid(three, 'b', 4100), 'b', 'c', true, 4200)
      expect(removePageGrid(linked, 'b', 5000).activeGridId).toBe('c')
    })

    it('refuse une grille inconnue', () => {
      expect(() => removePageGrid(two(), 'zzz', 5000)).toThrow(RangeError)
    })
  })

  describe('removeDocumentGrids', () => {
    it('retire les grilles posées sur un PDF qu’on enlève, et elles seules', () => {
      const project = addPageGrid(two(), { ...gridOf('c'), documentId: 'autre' }, 4000)
      const removed = removeDocumentGrids(project, gridOf('a').documentId, 5000)
      expect(removed.pageGrids?.map((grid) => grid.id)).toEqual(['c'])
      expect(removed.activeGridId).toBe('c')
    })

    it('ne change rien quand aucune grille n’est sur ce PDF, même sur un projet à grille intégrée', () => {
      const project = two()
      expect(removeDocumentGrids(project, 'inconnu', 5000)).toBe(project)
      const bare = written()
      expect(removeDocumentGrids(bare, 'inconnu', 5000)).toBe(bare)
    })
  })

  describe('cases colorées', () => {
    it('colore puis décolore une case d’une grille', () => {
      const colored = toggleGridMark(two(), 'a', 2, 3, orange as string, 4000)
      expect(colored.pageGrids?.[0]?.marks).toEqual({ '2,3': orange })
      const cleared = toggleGridMark(colored, 'a', 2, 3, orange as string, 4500)
      expect(cleared.pageGrids?.[0]).not.toHaveProperty('marks')
      expect(cleared.updatedAt).toBe(4500)
    })

    it('refuse une case hors grille ou une couleur hors palette', () => {
      expect(() => toggleGridMark(two(), 'a', 9, 1, orange as string, 4000)).toThrow(RangeError)
      expect(() => toggleGridMark(two(), 'a', 1, 1, 'red', 4000)).toThrow(RangeError)
    })

    it('efface toutes les cases d’une grille, ou celles d’une couleur', () => {
      let project = toggleGridMark(two(), 'a', 1, 1, orange as string, 4000)
      project = toggleGridMark(project, 'a', 1, 2, green as string, 4100)
      expect(clearGridMarks(project, 'a', orange as string, 4200).pageGrids?.[0]?.marks).toEqual({ '1,2': green })
      expect(clearGridMarks(project, 'a', undefined, 4200).pageGrids?.[0]).not.toHaveProperty('marks')
    })
  })

  describe('migrateProject (projets enregistrés avec une seule grille)', () => {
    const legacy = { ...written(), pageGrid: { documentId: 'd1', page: 4, box: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.5 }, columns: 10, rows: 8 } }

    it('range l’ancienne grille unique dans la liste, suivie, avec un nom', () => {
      const migrated = migrateProject(legacy)
      expect(migrated).not.toHaveProperty('pageGrid')
      expect(migrated.pageGrids).toHaveLength(1)
      expect(migrated.pageGrids?.[0]).toMatchObject({ name: 'Grille 1', documentId: 'd1', page: 4, columns: 10, rows: 8, done: 0 })
      expect(migrated.activeGridId).toBe(migrated.pageGrids?.[0]?.id)
    })

    it('rend le projet tel quel quand il est déjà à jour', () => {
      const project = two()
      expect(migrateProject(project)).toBe(project)
      expect(migrateProject(written())).toEqual(written())
    })

    it('garde la place de l’ancienne grille unique : les rangs tricotés viennent du rang en cours', () => {
      const late = { ...legacy, tracker: { ...legacy.tracker, row: 11 } }
      expect(migrateProject(late).pageGrids?.[0]?.done).toBe(10)
    })

    it('remplace l’ancien rang de départ : la grille suivie garde son rang, les autres repartent de 0', () => {
      const project = two()
      const stored = {
        ...project,
        tracker: { ...project.tracker, row: 20 },
        pageGrids: project.pageGrids?.map((grid) => {
          const old: Record<string, unknown> = { ...grid, startRow: grid.id === 'a' ? 13 : 5 }
          delete old.done
          return old
        }),
      } as unknown as Project
      const migrated = migrateProject(stored)
      expect(migrated.pageGrids?.map((grid) => grid.done)).toEqual([7, 0])
      expect(migrated.pageGrids?.[0]).not.toHaveProperty('startRow')
    })

    it('revenu avant le rang de départ de sa grille, un ancien projet garde le rang de grille qu’il montrait', () => {
      const project = addPageGrid(written(), gridOf('a'), 2000)
      const stored = {
        ...project,
        tracker: { ...project.tracker, row: 9 },
        pageGrids: project.pageGrids?.map((grid) => {
          const old: Record<string, unknown> = { ...grid, startRow: 10 }
          delete old.done
          return old
        }),
      } as unknown as Project
      // 8 rangs de grille, un rang avant le départ : l’ancienne application montrait le rang 8.
      expect(migrateProject(stored).pageGrids?.[0]?.done).toBe(7)
    })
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
