import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReminderBanner } from './ReminderBanner'

describe('<ReminderBanner />', () => {
  it("n'affiche rien quand aucune règle ne tombe sur ce rang", () => {
    const { container } = render(<ReminderBanner reminders={[]} row={7} onAcknowledge={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("annonce les règles à faire, leur occurrence et le rang", () => {
    render(
      <ReminderBanner
        reminders={[
          { id: 'r', name: 'Diminuer', occurrence: 1, of: 5 },
          { id: 's', name: 'Augmenter', occurrence: 2, of: 2 },
        ]}
        row={7}
        onAcknowledge={vi.fn()}
      />,
    )
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Diminuer + Augmenter')
    expect(status).toHaveTextContent('1 sur 5 · 2 sur 2 — rang 7')
  })

  it('se ferme en acquittant tous les rappels du rang', async () => {
    const onAcknowledge = vi.fn()
    render(<ReminderBanner reminders={[{ id: 'r', name: 'Diminuer', occurrence: 1, of: 5 }]} row={7} onAcknowledge={onAcknowledge} />)
    await userEvent.click(screen.getByRole('button', { name: "C'est fait" }))
    expect(onAcknowledge).toHaveBeenCalledOnce()
  })
})
