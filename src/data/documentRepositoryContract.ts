import { describe, expect, it } from 'vitest'
import { createDocument, type DocumentRepository } from '../domain/documents'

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
  })
}
