import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MARKER_STYLE, type MarkerStyle, type RowMarkerMode } from '../../domain/projects'
import { MarkerSheet } from './MarkerSheet'

function setup({ mode = 'band', row = 3, style = {}, columnHidden = false }: { mode?: RowMarkerMode; row?: number; style?: Partial<MarkerStyle>; columnHidden?: boolean } = {}) {
  const onStyle = vi.fn()
  const onMode = vi.fn()
  const onClose = vi.fn()
  const onColumnHidden = vi.fn()
  const user = userEvent.setup()
  render(
    <MarkerSheet style={{ ...DEFAULT_MARKER_STYLE, ...style }} mode={mode} row={row} columnHidden={columnHidden} onStyle={onStyle} onMode={onMode} onColumnHidden={onColumnHidden} onClose={onClose} />,
  )
  return { user, onStyle, onMode, onClose, onColumnHidden }
}

const group = (name: string) => screen.getByRole('group', { name })

describe('<MarkerSheet />', () => {
  it('propose les trois modes du marqueur de rang, celui en cours enfoncé', async () => {
    const { user, onMode } = setup()
    expect(screen.getByRole('button', { name: 'Surligné' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Inversé' }))
    expect(onMode).toHaveBeenLastCalledWith('inverted')
    await user.click(within(group('Marqueur de rang')).getByRole('button', { name: 'Masqué' }))
    expect(onMode).toHaveBeenLastCalledWith('off')
  })

  it('affiche ou masque le marqueur de colonne (retour QA)', async () => {
    const { user, onColumnHidden } = setup()
    expect(within(group('Marqueur de colonne')).getByRole('button', { name: 'Affiché' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(group('Marqueur de colonne')).getByRole('button', { name: 'Masqué' }))
    expect(onColumnHidden).toHaveBeenLastCalledWith(true)
  })

  it('colonne masquée : on peut la réafficher, sans choisir de couleur pour un trait qu’on ne voit pas', async () => {
    const { user, onColumnHidden } = setup({ columnHidden: true })
    expect(screen.queryByRole('group', { name: 'Couleur de la colonne' })).not.toBeInTheDocument()
    await user.click(within(group('Marqueur de colonne')).getByRole('button', { name: 'Affiché' }))
    expect(onColumnHidden).toHaveBeenLastCalledWith(false)
  })

  it('surligné : choisit la couleur du rang et celle de la colonne', async () => {
    const { user, onStyle } = setup()
    await user.click(within(group('Couleur du rang')).getByRole('button', { name: 'bleu' }))
    expect(onStyle).toHaveBeenLastCalledWith({ rowColor: '#3a78c2' })
    await user.click(within(group('Couleur de la colonne')).getByRole('button', { name: 'vert' }))
    expect(onStyle).toHaveBeenLastCalledWith({ columnColor: '#2f5d62' })
  })

  it('montre la couleur en cours, même hors du nuancier, et en accepte n’importe quelle autre', () => {
    const { onStyle } = setup({ style: { rowColor: '#123456' } })
    expect(within(group('Couleur du rang')).getByRole('button', { name: '#123456' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('Couleur du rang : autre couleur'), { target: { value: '#abcdef' } })
    expect(onStyle).toHaveBeenLastCalledWith({ rowColor: '#abcdef' })
  })

  it('inversé : une couleur de voile, et l’alternance pair / impair à cocher', async () => {
    const { user, onStyle } = setup({ mode: 'inverted' })
    expect(screen.queryByRole('group', { name: 'Couleur du rang' })).not.toBeInTheDocument()
    await user.click(within(group('Couleur du voile')).getByRole('button', { name: 'bleu' }))
    expect(onStyle).toHaveBeenLastCalledWith({ veilColor: '#3a78c2' })
    await user.click(screen.getByRole('checkbox', { name: 'Changer de couleur : rang pair / impair' }))
    expect(onStyle).toHaveBeenLastCalledWith({ parity: true })
  })

  it('avec l’alternance : deux couleurs, et celle qui sert en ce moment est signalée', async () => {
    const { user, onStyle } = setup({ mode: 'inverted', row: 3, style: { parity: true } })
    expect(screen.queryByRole('group', { name: 'Couleur du voile' })).not.toBeInTheDocument()
    await user.click(within(group('Voile des rangs impairs (en ce moment)')).getByRole('button', { name: 'vert' }))
    expect(onStyle).toHaveBeenLastCalledWith({ oddColor: '#2f5d62' })
    await user.click(within(group('Voile des rangs pairs')).getByRole('button', { name: 'noir' }))
    expect(onStyle).toHaveBeenLastCalledWith({ evenColor: '#1f1a24' })
  })

  it('masqué : il ne reste que la couleur de la colonne', () => {
    setup({ mode: 'off' })
    expect(screen.getAllByRole('group').map((node) => node.getAttribute('aria-label'))).toEqual(['Marqueur de rang', 'Marqueur de colonne', 'Couleur de la colonne'])
  })

  it('se ferme', async () => {
    const { user, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalled()
  })
})
