import { describe, expect, it } from 'vitest'
import { createDocument, type Clip, type DocumentRepository, type Stroke } from '../domain/documents'

const make = (id: string, projectId: string, addedAt: number) =>
  createDocument({ id, projectId, fileName: `${id}.pdf`, pageCount: 3, now: addedAt })

const bytes = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer

/**
 * Contrat commun à tous les dépôts de documents (Dexie, mémoire…) : un nouveau dépôt est valide
 * s'il passe exactement ces tests.
 */
export function describeDocumentRepository(
  label: string,
  create: () => Promise<DocumentRepository> | DocumentRepository,
): void {
  describe(`DocumentRepository — ${label}`, () => {
    it('est vide au départ', async () => {
      const repository = await create()
      expect(await repository.listByProject('p1')).toEqual([])
      expect(await repository.data('absent')).toBeUndefined()
    })

    it('relit les métadonnées et les octets exactement comme ajoutés', async () => {
      const repository = await create()
      const document = make('d1', 'p1', 1000)
      await repository.add(document, bytes(37, 80, 68, 70))
      expect(await repository.listByProject('p1')).toEqual([document])
      expect([...new Uint8Array((await repository.data('d1')) as ArrayBuffer)]).toEqual([37, 80, 68, 70])
    })

    it('ne renvoie pas les octets dans la liste (légère à charger)', async () => {
      const repository = await create()
      await repository.add(make('d1', 'p1', 1), bytes(1, 2, 3))
      expect(Object.keys((await repository.listByProject('p1'))[0] as object).sort()).toEqual([
        'addedAt',
        'id',
        'name',
        'pageCount',
        'projectId',
      ])
    })

    it("ne liste que les documents du projet demandé, dans l'ordre d'ajout", async () => {
      const repository = await create()
      await repository.add(make('b', 'p1', 2000), bytes(2))
      await repository.add(make('autre', 'p2', 1500), bytes(9))
      await repository.add(make('a', 'p1', 1000), bytes(1))
      expect((await repository.listByProject('p1')).map((document) => document.id)).toEqual(['a', 'b'])
      expect((await repository.listByProject('p2')).map((document) => document.id)).toEqual(['autre'])
    })

    it("isole les octets : modifier ce qu'on a lu ne change pas le dépôt", async () => {
      const repository = await create()
      await repository.add(make('d1', 'p1', 1), bytes(1, 2, 3))
      new Uint8Array((await repository.data('d1')) as ArrayBuffer).fill(0)
      expect([...new Uint8Array((await repository.data('d1')) as ArrayBuffer)]).toEqual([1, 2, 3])
    })

    it('supprime un document avec ses octets, et ignore un identifiant inconnu', async () => {
      const repository = await create()
      await repository.add(make('d1', 'p1', 1), bytes(1))
      await repository.remove('d1')
      await repository.remove('inconnu')
      expect(await repository.listByProject('p1')).toEqual([])
      expect(await repository.data('d1')).toBeUndefined()
    })

    it('dit si un identifiant existe, quel que soit le projet (sans lire les octets)', async () => {
      const repository = await create()
      await repository.add(make('d1', 'p1', 1), bytes(1))
      expect(await repository.hasDocument('d1')).toBe(true)
      expect(await repository.hasDocument('inconnu')).toBe(false)
      await repository.remove('d1')
      expect(await repository.hasDocument('d1')).toBe(false)
    })

    describe('captures de zone', () => {
      const makeClip = (id: string, documentId: string, createdAt: number, name = id): Clip => ({
        id,
        documentId,
        name,
        page: 2,
        region: { x: 0.1, y: 0.2, w: 0.5, h: 0.25 },
        createdAt,
      })

      it('est vide au départ', async () => {
        expect(await (await create()).listClips('d1')).toEqual([])
      })

      it("relit les captures d'un document, dans l'ordre de création, sans celles des autres", async () => {
        const repository = await create()
        await repository.saveClip(makeClip('b', 'd1', 2000))
        await repository.saveClip(makeClip('autre', 'd2', 1500))
        await repository.saveClip(makeClip('a', 'd1', 1000))
        expect((await repository.listClips('d1')).map((clip) => clip.id)).toEqual(['a', 'b'])
        expect(await repository.listClips('d1')).toEqual([makeClip('a', 'd1', 1000), makeClip('b', 'd1', 2000)])
        expect((await repository.listClips('d2')).map((clip) => clip.id)).toEqual(['autre'])
      })

      it('remplace une capture de même identifiant (renommer)', async () => {
        const repository = await create()
        await repository.saveClip(makeClip('a', 'd1', 1000, 'Avant'))
        await repository.saveClip(makeClip('a', 'd1', 1000, 'Après'))
        expect((await repository.listClips('d1')).map((clip) => clip.name)).toEqual(['Après'])
      })

      it("isole les captures : modifier ce qu'on a lu ne change pas le dépôt", async () => {
        const repository = await create()
        await repository.saveClip(makeClip('a', 'd1', 1000))
        const [read] = await repository.listClips('d1')
        ;(read?.region as { x: number }).x = 0.9
        expect((await repository.listClips('d1'))[0]?.region.x).toBe(0.1)
      })

      it('dit si une capture existe, quel que soit son document', async () => {
        const repository = await create()
        await repository.saveClip(makeClip('a', 'd1', 1000))
        expect(await repository.hasClip('a')).toBe(true)
        expect(await repository.hasClip('inconnu')).toBe(false)
        await repository.removeClip('a')
        expect(await repository.hasClip('a')).toBe(false)
      })

      it('supprime une capture et ignore un identifiant inconnu', async () => {
        const repository = await create()
        await repository.saveClip(makeClip('a', 'd1', 1000))
        await repository.saveClip(makeClip('b', 'd1', 2000))
        await repository.removeClip('a')
        await repository.removeClip('inconnu')
        expect((await repository.listClips('d1')).map((clip) => clip.id)).toEqual(['b'])
      })

      it('supprime les captures avec leur document', async () => {
        const repository = await create()
        await repository.add(make('d1', 'p1', 1), bytes(1))
        await repository.add(make('d2', 'p1', 2), bytes(2))
        await repository.saveClip(makeClip('a', 'd1', 1000))
        await repository.saveClip(makeClip('b', 'd2', 1000))
        await repository.remove('d1')
        expect(await repository.listClips('d1')).toEqual([])
        expect((await repository.listClips('d2')).map((clip) => clip.id)).toEqual(['b'])
      })
    })

    describe('gribouillis (traits)', () => {
      const makeStroke = (id: string, documentId: string, createdAt: number, page = 2): Stroke => ({
        id,
        documentId,
        page,
        kind: 'pen',
        size: 'medium',
        color: '#d3334f',
        points: [
          { x: 0.1, y: 0.2 },
          { x: 0.4, y: 0.5 },
        ],
        createdAt,
      })

      it('est vide au départ', async () => {
        expect(await (await create()).listStrokes('d1')).toEqual([])
      })

      it("relit les traits d'un document, dans l'ordre de création, sans ceux des autres", async () => {
        const repository = await create()
        await repository.saveStroke(makeStroke('b', 'd1', 2000))
        await repository.saveStroke(makeStroke('autre', 'd2', 1500))
        await repository.saveStroke(makeStroke('a', 'd1', 1000))
        expect(await repository.listStrokes('d1')).toEqual([makeStroke('a', 'd1', 1000), makeStroke('b', 'd1', 2000)])
        expect((await repository.listStrokes('d2')).map((stroke) => stroke.id)).toEqual(['autre'])
      })

      it("isole les traits : modifier ce qu'on a lu ne change pas le dépôt", async () => {
        const repository = await create()
        await repository.saveStroke(makeStroke('a', 'd1', 1000))
        const [read] = await repository.listStrokes('d1')
        ;(read?.points[0] as { x: number }).x = 0.9
        expect((await repository.listStrokes('d1'))[0]?.points[0]?.x).toBe(0.1)
      })

      it('dit si un trait existe, quel que soit son document', async () => {
        const repository = await create()
        await repository.saveStroke(makeStroke('a', 'd1', 1000))
        expect(await repository.hasStroke('a')).toBe(true)
        expect(await repository.hasStroke('inconnu')).toBe(false)
        await repository.removeStroke('a')
        expect(await repository.hasStroke('a')).toBe(false)
      })

      it('supprime un trait et ignore un identifiant inconnu', async () => {
        const repository = await create()
        await repository.saveStroke(makeStroke('a', 'd1', 1000))
        await repository.saveStroke(makeStroke('b', 'd1', 2000))
        await repository.removeStroke('a')
        await repository.removeStroke('inconnu')
        expect((await repository.listStrokes('d1')).map((stroke) => stroke.id)).toEqual(['b'])
      })

      it('supprime tous les traits d’une page, sans toucher aux autres pages ni aux autres documents', async () => {
        const repository = await create()
        await repository.saveStroke(makeStroke('p2a', 'd1', 1, 2))
        await repository.saveStroke(makeStroke('p2b', 'd1', 2, 2))
        await repository.saveStroke(makeStroke('p3', 'd1', 3, 3))
        await repository.saveStroke(makeStroke('autre', 'd2', 4, 2))
        await repository.clearPage('d1', 2)
        expect((await repository.listStrokes('d1')).map((stroke) => stroke.id)).toEqual(['p3'])
        expect((await repository.listStrokes('d2')).map((stroke) => stroke.id)).toEqual(['autre'])
      })

      it('supprime les traits avec leur document', async () => {
        const repository = await create()
        await repository.add(make('d1', 'p1', 1), bytes(1))
        await repository.add(make('d2', 'p1', 2), bytes(2))
        await repository.saveStroke(makeStroke('a', 'd1', 1000))
        await repository.saveStroke(makeStroke('b', 'd2', 1000))
        await repository.remove('d1')
        expect(await repository.listStrokes('d1')).toEqual([])
        expect((await repository.listStrokes('d2')).map((stroke) => stroke.id)).toEqual(['b'])
      })
    })
  })
}
