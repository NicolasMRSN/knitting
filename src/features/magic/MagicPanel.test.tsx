import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Chart, MagicMarker, Overrides } from '../../domain/charts'
import { MagicPanel } from './MagicPanel'
import { useMagicEditor } from './useMagicEditor'

// rang 1 (bas) : e d o e ; rang 2 : e e d o  → 3 endroits, 2 envers, 2 jetés... (e:4, d:2, o:2)
const chart: Chart = {
  rows: 2,
  cols: 4,
  cells: [
    ['e', 'd', 'o', 'e'],
    ['e', 'e', 'd', 'o'],
  ],
}
const knit: MagicMarker = { id: 'm1', name: 'Endroit', color: '#bcdcff', symbolId: 'e' }

function Harness({ initial = [knit], onClose = vi.fn() }: { initial?: readonly MagicMarker[]; onClose?: () => void }) {
  const [markers, setMarkers] = useState<readonly MagicMarker[]>(initial)
  const [overrides, setOverrides] = useState<Overrides>({})
  const [showRunCounts, setShowRunCounts] = useState(true)
  const editor = useMagicEditor({
    chart,
    markers,
    overrides,
    onChange: (changes) => {
      if (changes.markers) setMarkers(changes.markers)
      if (changes.overrides) setOverrides(changes.overrides)
    },
  })
  return (
    <>
      {/* Simule les taps sur la grille */}
      <button onClick={() => editor.tapCell({ row: 1, stitch: 3 })}>tap jeté</button>
      <button onClick={() => editor.tapCell({ row: 1, stitch: 2 })}>tap envers</button>
      <button onClick={() => editor.tapCell({ row: 1, stitch: 1 })}>tap endroit</button>
      <div aria-label="état">{`${markers.map((m) => `${m.name}=${m.color}`).join('|')} nombres:${showRunCounts}`}</div>
      <MagicPanel
        chart={chart}
        markers={markers}
        overrides={overrides}
        showRunCounts={showRunCounts}
        editor={editor}
        onToggleNumbers={setShowRunCounts}
        onClose={onClose}
      />
    </>
  )
}

const state = () => screen.getByLabelText('état')

describe('<MagicPanel />', () => {
  it("explique quoi faire au départ et liste les marqueurs avec « Nouveau »", () => {
    render(<Harness />)
    expect(screen.getByRole('status')).toHaveTextContent(/Touchez une case d'exemple/)
    expect(screen.getByRole('button', { name: 'Endroit' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /Nouveau/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Colorer/ })).toBeDisabled()
  })

  it("colore toutes les cases du symbole touché : exemple, couleur, nom, baguette", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'tap jeté' }))
    expect(screen.getByRole('status')).toHaveTextContent('Exemple : Jeté')
    expect(screen.getByRole('status')).toHaveTextContent('2 cases identiques')
    const wand = screen.getByRole('button', { name: /Colorer 2/ })
    expect(wand).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Couleur Orange' }))
    await user.type(screen.getByRole('textbox', { name: 'Nom du marqueur' }), 'Mes jetés')
    await user.click(wand)
    expect(state()).toHaveTextContent('Endroit=#bcdcff|Mes jetés=#ffc08a')
    expect(screen.getByRole('button', { name: 'Mes jetés' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('« Mes jetés » : 2 cases')
  })

  it('donne le nom du symbole quand on ne tape rien', async () => {
    const user = userEvent.setup()
    render(<Harness initial={[]} />)
    await user.click(screen.getByRole('button', { name: 'tap envers' }))
    await user.click(screen.getByRole('button', { name: /Colorer 2/ }))
    expect(screen.getByRole('button', { name: 'Envers' })).toBeInTheDocument()
  })

  it("reprend la couleur d'un marqueur existant quand on retouche son symbole", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'tap endroit' }))
    expect(screen.getByRole('button', { name: 'Couleur Bleu clair' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('sélectionne un marqueur, le recolore et le renomme en direct', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    expect(screen.getByRole('status')).toHaveTextContent('« Endroit » : 4 cases')
    await user.click(screen.getByRole('button', { name: 'Couleur Vert' }))
    expect(state()).toHaveTextContent('Endroit=#bdeeb0')
    const name = screen.getByRole('textbox', { name: 'Nom du marqueur' })
    expect(name).toHaveValue('Endroit')
    await user.clear(name)
    expect(state()).toHaveTextContent('Endroit=#bdeeb0') // un nom vide garde l'ancien
    await user.type(name, 'Fond')
    expect(state()).toHaveTextContent('Fond=#bdeeb0')
    expect(screen.getByRole('button', { name: 'Fond' })).toBeInTheDocument()
  })

  it('règle l’opacité du marqueur sélectionné (retour QA)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.queryByRole('slider', { name: /Opacité/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    expect(screen.getByText('Opacité du marqueur « Endroit » : 100 %')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Moins opaque' }))
    expect(screen.getByText('Opacité du marqueur « Endroit » : 90 %')).toBeInTheDocument()
  })

  it("corrige case par case : une case rejoint le marqueur, puis le quitte", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    const manual = screen.getByRole('button', { name: /Case par case/ })
    await user.click(manual)
    expect(manual).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(/Case par case/)
    await user.click(screen.getByRole('button', { name: 'tap jeté' }))
    expect(screen.getByRole('status')).toHaveTextContent('5 cases')
    await user.click(screen.getByRole('button', { name: 'tap jeté' }))
    expect(screen.getByRole('status')).toHaveTextContent('4 cases')
  })

  it('supprime un marqueur en deux taps', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    await user.click(screen.getByRole('button', { name: 'Supprimer le marqueur' }))
    expect(screen.getByRole('button', { name: 'Endroit' })).toBeInTheDocument() // pas encore
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(screen.queryByRole('button', { name: 'Endroit' })).not.toBeInTheDocument()
    expect(state()).not.toHaveTextContent('Endroit')
  })

  it('change de marqueur : la confirmation de suppression est annulée', async () => {
    const user = userEvent.setup()
    render(<Harness initial={[knit, { id: 'm2', name: 'Envers', color: '#ffc2d9', symbolId: 'd' }]} />)
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    await user.click(screen.getByRole('button', { name: 'Supprimer le marqueur' }))
    await user.click(screen.getByRole('button', { name: 'Envers' }))
    expect(screen.getByRole('button', { name: 'Supprimer le marqueur' })).toBeInTheDocument()
  })

  it("« Nouveau » revient à la création", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Endroit' }))
    await user.click(screen.getByRole('button', { name: /Nouveau/ }))
    expect(screen.getByRole('textbox', { name: 'Nom du marqueur' })).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Supprimer le marqueur' })).not.toBeInTheDocument()
  })

  it('active ou coupe les nombres sur les suites, et se ferme', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('checkbox', { name: 'Nombres' }))
    expect(state()).toHaveTextContent('nombres:false')
    await user.click(screen.getByRole('button', { name: 'Fermer les marqueurs magiques' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
