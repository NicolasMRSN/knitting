import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeHandle } from './fakePdfEngine'
import { renderPageImage } from './pageImage'

afterEach(() => vi.restoreAllMocks())

describe('renderPageImage', () => {
  it('rend la page hors écran à la largeur demandée et rend ses pixels', async () => {
    const data = new Uint8ClampedArray(8 * 4 * 4).fill(7)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ getImageData: () => ({ data, width: 8, height: 4 }) }) as never)
    const handle = fakeHandle(1)
    const render = vi.spyOn(handle, 'render')
    const image = await renderPageImage(handle, 1, 1200)
    expect(image).toEqual({ width: 8, height: 4, data })
    // La page du faux moteur fait 600 points de large : l'échelle est la largeur demandée sur la largeur de la page.
    expect(render.mock.calls[0]?.[1]).toBeCloseTo(2)
  })

  it('rend null quand le navigateur n’offre pas de canvas', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
    expect(await renderPageImage(fakeHandle(1), 1, 1000)).toBeNull()
  })

  it('laisse remonter l’échec du rendu', async () => {
    const handle = { ...fakeHandle(1), render: () => ({ done: Promise.reject(new Error('rendu')), cancel: vi.fn() }) }
    await expect(renderPageImage(handle, 1, 1000)).rejects.toThrow('rendu')
  })
})
