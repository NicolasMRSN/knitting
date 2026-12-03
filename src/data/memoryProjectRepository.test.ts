import { describe, expect, it } from 'vitest'
import { createProject } from '../domain/projects'
import { MemoryProjectRepository } from './memoryProjectRepository'
import { describeProjectRepository } from './projectRepositoryContract'

describeProjectRepository('mémoire', () => new MemoryProjectRepository())

describe('MemoryProjectRepository', () => {
  it('isole les copies : modifier ce qu’on a lu ne change pas le dépôt', async () => {
    const repository = new MemoryProjectRepository()
    await repository.save(createProject({ id: 'p1', name: 'Pull', totalRows: 5, totalStitches: 5, now: 1 }))
    const read = await repository.get('p1')
    ;(read as { name: string }).name = 'trafiqué'
    expect((await repository.get('p1'))?.name).toBe('Pull')
  })
})
