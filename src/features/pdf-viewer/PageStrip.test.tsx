import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeHandle } from './fakePdfEngine'
import { PageStrip } from './PageStrip'

function setup(page = 2, pageCount = 4) {
  const handle = fakeHandle(pageCount)
  const onPage = vi.fn()
  const view = render(<PageStrip handle={handle} page={page} onPage={onPage} />)
  return { handle, onPage, user: userEvent.setup(), ...view }
}

describe('<PageStrip />', () => {
  it('montre une vignette par page et repère la page en cours', () => {
    setup(2, 4)
    expect(screen.getAllByRole('button', { name: /^Page \d$/ })).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'Page 3' })).not.toHaveAttribute('aria-current')
  })

  it('dessine chaque vignette en petit, à une échelle qui tient dans la vignette', async () => {
    const { handle } = setup(1, 3)
    await waitFor(() => expect(handle.renders).toHaveLength(3))
    expect(handle.renders.map((render) => render.page).sort()).toEqual([1, 2, 3])
    for (const render of handle.renders) expect(render.scale).toBeLessThan(0.3)
  })

  it("va à la page touchée, puis à la précédente et à la suivante", async () => {
    const { onPage, user } = setup(2, 4)
    await user.click(screen.getByRole('button', { name: 'Page 4' }))
    expect(onPage).toHaveBeenLastCalledWith(4)
    await user.click(screen.getByRole('button', { name: 'Page précédente' }))
    expect(onPage).toHaveBeenLastCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Page suivante' }))
    expect(onPage).toHaveBeenLastCalledWith(3)
  })

  it('désactive « précédente » sur la première page et « suivante » sur la dernière', () => {
    const first = setup(1, 3)
    expect(screen.getByRole('button', { name: 'Page précédente' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Page suivante' })).toBeEnabled()
    first.unmount()
    setup(3, 3)
    expect(screen.getByRole('button', { name: 'Page suivante' })).toBeDisabled()
  })

  it('annule les rendus en cours quand on quitte le PDF', async () => {
    const { handle, unmount } = setup(1, 2)
    await waitFor(() => expect(handle.renders).toHaveLength(2))
    unmount()
    expect(handle.cancels).toHaveBeenCalledTimes(2)
  })

  it('garde la page en cours visible dans la bande défilante', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    setup(3, 4)
    expect(scrollIntoView).toHaveBeenCalled()
    // @ts-expect-error — retire la doublure pour ne pas fuir vers les autres tests
    delete Element.prototype.scrollIntoView
  })
})
