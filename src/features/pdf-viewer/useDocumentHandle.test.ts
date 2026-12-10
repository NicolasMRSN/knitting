import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MemoryDocumentRepository } from '../../data/memoryDocumentRepository'
import { createDocument } from '../../domain/documents'
import { fakePdfBytes, fakePdfEngine } from './fakePdfEngine'
import { useDocumentHandle } from './useDocumentHandle'

async function repositoryWith(...ids: string[]) {
  const repository = new MemoryDocumentRepository()
  for (const id of ids) await repository.add(createDocument({ id, projectId: 'p1', fileName: `${id}.pdf`, pageCount: 3, now: 1 }), fakePdfBytes(3))
  return repository
}

describe('useDocumentHandle', () => {
  it('ne fait rien sans document', () => {
    const { result } = renderHook(() => useDocumentHandle({ documentId: undefined, repository: new MemoryDocumentRepository(), engine: fakePdfEngine() }))
    expect(result.current).toEqual({ handle: null, status: 'idle' })
  })

  it('ouvre le PDF demandé, indépendamment de celui qu’on regarde ailleurs', async () => {
    const repository = await repositoryWith('a', 'b')
    const engine = fakePdfEngine()
    const { result, rerender } = renderHook(({ id }) => useDocumentHandle({ documentId: id, repository, engine }), { initialProps: { id: 'a' } })
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.handle?.pageCount).toBe(3)
    rerender({ id: 'b' })
    expect(result.current.handle).toBeNull()
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })

  it('signale un PDF introuvable', async () => {
    const { result } = renderHook(() => useDocumentHandle({ documentId: 'disparu', repository: new MemoryDocumentRepository(), engine: fakePdfEngine() }))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.handle).toBeNull()
  })

  it('libère le PDF en le quittant', async () => {
    const repository = await repositoryWith('a')
    const engine = fakePdfEngine()
    const { result, unmount } = renderHook(() => useDocumentHandle({ documentId: 'a', repository, engine }))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    unmount()
    expect(engine.handles[0]?.destroy).toHaveBeenCalledOnce()
  })
})
