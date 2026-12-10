import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPageGrid, DEFAULT_TOLERANCE, type RgbaImage } from '../../domain/pagegrid'
import { fakeHandle } from '../pdf-viewer/fakePdfEngine'
import { renderPageImage } from '../pdf-viewer/pageImage'
import { useSimilarCells } from './useSimilarCells'

vi.mock('../pdf-viewer/pageImage', () => ({ renderPageImage: vi.fn() }))

const WIDTH = 80
const HEIGHT = 40
/** Une grille de 4 × 2 cases de 20 px : la case (1,1) (en bas à droite) et la (2,4) (en haut à gauche) sont noires, les autres blanches. */
const grid = createPageGrid({ id: 'g1', name: 'G', documentId: 'd', page: 1, box: { left: 0, top: 0, right: 1, bottom: 1 }, columns: 4, rows: 2 })
function image(): RgbaImage {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255)
  const black = (x0: number, y0: number) => {
    for (let y = y0; y < y0 + 20; y++) for (let x = x0; x < x0 + 20; x++) data.fill(0, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3)
  }
  black(60, 20)
  black(0, 0)
  return { width: WIDTH, height: HEIGHT, data }
}

const mocked = vi.mocked(renderPageImage)
beforeEach(() => {
  mocked.mockReset()
  mocked.mockResolvedValue(image())
})

function setup(overrides: { grid?: typeof grid | undefined; handle?: ReturnType<typeof fakeHandle> | null } = {}) {
  return renderHook((props: { grid: typeof grid | undefined }) => useSimilarCells({ handle: 'handle' in overrides ? overrides.handle ?? null : fakeHandle(1), grid: props.grid }), {
    initialProps: { grid: 'grid' in overrides ? overrides.grid : grid },
  })
}

describe('useSimilarCells', () => {
  it('ne propose rien tant qu’aucune case n’est choisie, et retient la dernière case touchée', () => {
    const { result } = setup()
    expect(result.current.picked).toBeNull()
    expect(result.current.state).toEqual({ phase: 'idle' })
    act(() => result.current.pick(1, 1))
    expect(result.current.picked).toBe('1,1')
    act(() => result.current.pick(2, 4))
    expect(result.current.picked).toBe('2,4')
  })

  it('cherche les cases semblables à la case choisie et les propose, sans rien colorer', async () => {
    const { result } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    expect(result.current.state).toEqual({ phase: 'searching' })
    await waitFor(() => expect(result.current.state.phase).toBe('proposal'))
    expect(result.current.state).toMatchObject({ phase: 'proposal', tolerance: DEFAULT_TOLERANCE, cells: ['1,1', '2,4'] })
    expect(mocked).toHaveBeenCalledOnce()
  })

  it('une case blanche retrouve les cases blanches', async () => {
    const { result } = setup()
    act(() => result.current.pick(1, 2))
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state.phase).toBe('proposal'))
    expect(result.current.state).toMatchObject({ cells: ['1,2', '1,3', '1,4', '2,1', '2,2', '2,3'] })
  })

  it('la tolérance change la proposition sans refaire le rendu', async () => {
    const { result } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state.phase).toBe('proposal'))
    act(() => result.current.setTolerance(1))
    expect(result.current.state).toMatchObject({ phase: 'proposal', tolerance: 1 })
    expect(mocked).toHaveBeenCalledOnce()
  })

  it('une case touchée dans la proposition s’ajoute ou se retire à la main, et la tolérance repart de la recherche', async () => {
    const { result } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state.phase).toBe('proposal'))
    act(() => result.current.toggle(1, 3))
    expect(result.current.state).toMatchObject({ cells: ['1,1', '1,3', '2,4'] })
    act(() => result.current.toggle(2, 4))
    expect(result.current.state).toMatchObject({ cells: ['1,1', '1,3'] })
    act(() => result.current.setTolerance(0))
    expect(result.current.state).toMatchObject({ cells: ['1,1', '2,4'] })
  })

  it('abandonne la proposition, même pendant la recherche', async () => {
    let finish: (value: RgbaImage) => void = () => undefined
    mocked.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    const { result } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    act(() => result.current.cancel())
    await act(async () => finish(image()))
    expect(result.current.state).toEqual({ phase: 'idle' })
    expect(result.current.picked).toBe('1,1')
  })

  it('dit quand la page ne peut pas être comparée (rendu en échec ou pas de canvas)', async () => {
    mocked.mockRejectedValueOnce(new Error('rendu'))
    const { result } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state).toEqual({ phase: 'error' }))
    mocked.mockResolvedValueOnce(null)
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state).toEqual({ phase: 'error' }))
  })

  it('ne cherche rien sans case choisie, sans PDF ni grille ; et oublie tout en changeant de grille', async () => {
    const none = setup({ handle: null })
    act(() => none.result.current.pick(1, 1))
    act(() => none.result.current.find())
    expect(none.result.current.state).toEqual({ phase: 'idle' })
    const bare = setup()
    act(() => bare.result.current.find())
    expect(bare.result.current.state).toEqual({ phase: 'idle' })
    expect(mocked).not.toHaveBeenCalled()

    const { result, rerender } = setup()
    act(() => result.current.pick(1, 1))
    act(() => result.current.find())
    await waitFor(() => expect(result.current.state.phase).toBe('proposal'))
    rerender({ grid: createPageGrid({ id: 'g2', name: 'H', documentId: 'd', page: 1, box: grid.box, columns: 4, rows: 2 }) })
    expect(result.current.state).toEqual({ phase: 'idle' })
    expect(result.current.picked).toBeNull()
  })

  it('sans grille, rien ne bouge', () => {
    const { result } = setup({ grid: undefined })
    act(() => result.current.pick(1, 1))
    act(() => result.current.toggle(1, 1))
    act(() => result.current.setTolerance(0.3))
    expect(result.current.picked).toBeNull()
  })
})
