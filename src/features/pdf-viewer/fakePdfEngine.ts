import { vi, type Mock } from 'vitest'
import type { Region } from '../../domain/documents'
import type { PdfDocumentHandle, PdfEngine, PdfRender } from './pdfEngine'

export const PAGE_SIZE = { width: 600, height: 800 }

export interface FakeHandle extends PdfDocumentHandle {
  readonly renders: { page: number; scale: number; region: Region | undefined }[]
  readonly cancels: Mock<() => void>
  readonly destroy: Mock<() => void>
}

export function fakeHandle(pageCount: number): FakeHandle {
  const renders: { page: number; scale: number; region: Region | undefined }[] = []
  const cancels = vi.fn<() => void>()
  return {
    pageCount,
    renders,
    cancels,
    destroy: vi.fn<() => void>(),
    pageSize: async () => PAGE_SIZE,
    render(page, scale, _canvas, region): PdfRender {
      renders.push({ page, scale, region })
      return { done: Promise.resolve(), cancel: cancels }
    },
  }
}

/** Moteur de test : « ouvre » n'importe quel contenu sauf `BAD` ; le nombre de pages vient du 1er octet. */
export function fakePdfEngine(): PdfEngine & { readonly handles: FakeHandle[] } {
  const handles: FakeHandle[] = []
  return {
    handles,
    async open(data) {
      const first = new Uint8Array(data)[0] ?? 0
      if (first === 0) throw new Error('PDF illisible')
      const handle = fakeHandle(first)
      handles.push(handle)
      return handle
    },
  }
}

/** Un « PDF » de test : le premier octet est son nombre de pages (0 = fichier illisible). */
export const fakePdfBytes = (pageCount: number): ArrayBuffer => new Uint8Array([pageCount, 1, 2]).buffer
