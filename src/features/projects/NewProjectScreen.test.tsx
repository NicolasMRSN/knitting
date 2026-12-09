import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NewProjectScreen, type NewProjectInput } from './NewProjectScreen'

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('élément attendu')
  return value
}

function setup(onCreate: (input: NewProjectInput) => Promise<string | null> = async () => null) {
  const create = vi.fn(onCreate)
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(<NewProjectScreen onCreate={create} onClose={onClose} />)
  return { user, create, onClose }
}

const submit = () => screen.getByRole('button', { name: 'Créer le projet' })

describe('<NewProjectScreen />', () => {
  it('démarre avec une section sans rangs : le nombre de rangs est facultatif, le rang se compte sans fin', () => {
    setup()
    expect(screen.getByLabelText('Nom de la section 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Rangs de la section 1')).toHaveAccessibleDescription(/facultatif/i)
    expect(submit()).toBeEnabled()
    expect(screen.getByText(/sans fin/)).toBeInTheDocument()
  })

  it('crée un projet sans section quand on ne donne pas de rangs', async () => {
    const { user, create } = setup()
    await user.type(screen.getByLabelText('Nom du projet'), 'Chaussettes')
    await user.click(submit())
    const input = must(create.mock.calls[0])[0]
    expect(input.name).toBe('Chaussettes')
    expect(input.sections).toEqual([])
  })

  it('demande les rangs de chaque section dès qu’il y en a plusieurs', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    expect(submit()).toBeDisabled()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '20')
    await user.type(screen.getByLabelText('Rangs de la section 2'), '30')
    expect(submit()).toBeEnabled()
    expect(screen.queryByText(/sans fin/)).not.toBeInTheDocument()
  })

  it('additionne les rangs des sections et ajoute ou retire des sections', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '20')
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    await user.type(screen.getByLabelText('Rangs de la section 2'), '100')
    expect(screen.getByText('Total : 120 rangs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Supprimer la section 1' }))
    expect(screen.getByText('Total : 100 rangs')).toBeInTheDocument()
    expect(screen.queryByLabelText('Nom de la section 2')).not.toBeInTheDocument()
  })

  it('garde toujours une section : la dernière ne se supprime pas', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Supprimer la section 1' })).toBeDisabled()
  })

  it.each(['0', '-3', '2,5', 'abc'])('refuse « %s » comme nombre de rangs', async (value) => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Rangs de la section 1'), value)
    expect(submit()).toBeDisabled()
  })

  it('refuse un total de rangs que la sauvegarde ne saurait relire, et le dit', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '6000')
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    await user.type(screen.getByLabelText('Rangs de la section 2'), '6000')
    expect(submit()).toBeDisabled()
    expect(screen.getByText(/Le total dépasse 10.000 rangs/)).toBeInTheDocument()
  })

  it('explique le nombre de rangs attendu, relié à chaque champ', () => {
    setup()
    expect(screen.getByLabelText('Rangs de la section 1')).toHaveAccessibleDescription(/entier de rangs, de 1 à 10.000/)
  })

  it('met le focus sur le titre à l’ouverture, et sur la nouvelle section quand on en ajoute une', async () => {
    const { user } = setup()
    expect(screen.getByRole('heading', { name: 'Nouveau projet' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    expect(screen.getByLabelText('Nom de la section 2')).toHaveFocus()
  })

  it('crée le projet avec le nom, les sections (nommées ou non) et le PDF choisi', async () => {
    const { user, create } = setup()
    await user.type(screen.getByLabelText('Nom du projet'), 'Pull Skratstillet')
    await user.type(screen.getByLabelText('Nom de la section 1'), 'Bas devant')
    await user.type(screen.getByLabelText('Rangs de la section 1'), '20')
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    await user.type(screen.getByLabelText('Rangs de la section 2'), '30')
    const pdf = new File(['x'], 'skratstillet.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText(/PDF du patron/), pdf)
    expect(screen.getByText('skratstillet.pdf')).toBeInTheDocument()
    await user.click(submit())
    expect(create).toHaveBeenCalledOnce()
    const input = must(create.mock.calls[0])[0]
    expect(input.name).toBe('Pull Skratstillet')
    expect(input.file).toBe(pdf)
    expect(input.sections.map((section) => [section.name, section.rows])).toEqual([
      ['Bas devant', 20],
      ['Section', 30],
    ])
    expect(new Set(input.sections.map((section) => section.id)).size).toBe(2)
  })

  it('crée un projet sans PDF', async () => {
    const { user, create } = setup()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '10')
    await user.click(submit())
    expect(must(create.mock.calls[0])[0].file).toBeNull()
  })

  it('montre l’erreur du stockage ou du PDF, et laisse corriger', async () => {
    const { user } = setup(async () => "Ce fichier n'est pas un PDF lisible.")
    await user.type(screen.getByLabelText('Rangs de la section 1'), '10')
    await user.click(submit())
    expect(await screen.findByRole('alert')).toHaveTextContent("Ce fichier n'est pas un PDF lisible.")
    expect(submit()).toBeEnabled()
  })

  it('ne crée pas deux fois pendant l’enregistrement', async () => {
    let finish: (error: string | null) => void = () => undefined
    const { user, create } = setup(() => new Promise((resolve) => (finish = resolve)))
    await user.type(screen.getByLabelText('Rangs de la section 1'), '10')
    await user.click(submit())
    const busy = screen.getByRole('button', { name: 'Création…' })
    expect(busy).toBeDisabled()
    await user.click(busy)
    expect(create).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled()
    finish(null)
  })

  it('se ferme sans rien créer', async () => {
    const { user, create, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(create).not.toHaveBeenCalled()
  })
})

describe('<NewProjectScreen /> — nom proposé (Ravelry)', () => {
  it('démarre avec le nom du patron choisi, que l’on peut encore changer', async () => {
    const create = vi.fn(async (): Promise<string | null> => null)
    const user = userEvent.setup()
    render(<NewProjectScreen initialName="Skratstillet Pullover" onCreate={create} onClose={vi.fn()} />)
    const name = screen.getByLabelText('Nom du projet')
    expect(name).toHaveValue('Skratstillet Pullover')
    await user.type(name, ' (bleu)')
    await user.type(screen.getByLabelText('Nom de la section 1'), 'Corps')
    await user.type(screen.getByLabelText('Rangs de la section 1'), '40')
    await user.click(submit())
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Skratstillet Pullover (bleu)' }))
  })

  it('explique à quoi servent les sections, avec un exemple, et dit qu’elles sont facultatives', async () => {
    setup()
    expect(screen.getByRole('heading', { name: /Sections.*facultatif/i })).toBeInTheDocument()
    expect(screen.getByText(/Découpez le patron en parties/)).toHaveTextContent(/Corps · rang 12 sur 100/)
    expect(screen.getByText(/Découpez le patron en parties/)).toHaveTextContent(/Sans section/)
  })
})
