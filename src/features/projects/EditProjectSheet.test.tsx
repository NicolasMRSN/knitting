import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createProject, createWrittenProject, type Project } from '../../domain/projects'
import { EditProjectSheet } from './EditProjectSheet'

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('élément attendu')
  return value
}

const project = (row = 1): Project => {
  const base = createWrittenProject({
    id: 'w1',
    name: 'Pull',
    sections: [
      { id: 's1', name: 'Bas devant', rows: 20 },
      { id: 's2', name: 'Corps', rows: 100 },
    ],
    now: 1000,
  })
  return { ...base, tracker: { ...base.tracker, row } }
}

function setup(current: Project = project()) {
  const onSave = vi.fn()
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(<EditProjectSheet project={current} onSave={onSave} onClose={onClose} />)
  return { user, onSave, onClose }
}

describe('<EditProjectSheet />', () => {
  it('montre le nom et les sections du projet', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Modifier le projet' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nom du projet')).toHaveValue('Pull')
    expect(screen.getByLabelText('Nom de la section 2')).toHaveValue('Corps')
    expect(screen.getByLabelText('Rangs de la section 2')).toHaveValue('100')
    expect(screen.getByText('Total : 120 rangs')).toBeInTheDocument()
  })

  it('enregistre le nouveau nom, les sections changées ou ajoutées, en gardant les identifiants', async () => {
    const { user, onSave, onClose } = setup()
    await user.clear(screen.getByLabelText('Nom du projet'))
    await user.type(screen.getByLabelText('Nom du projet'), 'Skratstillet')
    await user.clear(screen.getByLabelText('Rangs de la section 1'))
    await user.type(screen.getByLabelText('Rangs de la section 1'), '25')
    await user.click(screen.getByRole('button', { name: 'Ajouter une section' }))
    await user.type(screen.getByLabelText('Nom de la section 3'), 'Manches')
    await user.type(screen.getByLabelText('Rangs de la section 3'), '60')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    const changes = must(onSave.mock.calls[0])[0]
    expect(changes.name).toBe('Skratstillet')
    expect(changes.sections.map((section: { id: string; name: string; rows: number }) => [section.id, section.name, section.rows])).toEqual([
      ['s1', 'Bas devant', 25],
      ['s2', 'Corps', 100],
      [expect.any(String), 'Manches', 60],
    ])
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('n’enregistre pas tant qu’une section est incomplète, et le dit', async () => {
    const { user, onSave } = setup()
    await user.clear(screen.getByLabelText('Rangs de la section 1'))
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '0')
    expect(screen.getByLabelText('Rangs de la section 1')).toBeInvalid()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('passe un patron à une seule section en rang sans fin quand on vide ses rangs', async () => {
    const { user, onSave } = setup(createWrittenProject({ id: 'w2', name: 'Chaussette', sections: [{ id: 's1', name: 'Tout', rows: 40 }], now: 1 }))
    await user.clear(screen.getByLabelText('Rangs de la section 1'))
    expect(screen.getByText(/sans fin/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(must(onSave.mock.calls[0])[0]).toEqual({ name: 'Chaussette', sections: [] })
  })

  it('propose de donner un nombre de rangs à un patron qui n’en avait pas', async () => {
    const open = createWrittenProject({ id: 'w3', name: 'Ouvert', sections: [], now: 1 })
    const { user, onSave } = setup(open)
    expect(screen.getByLabelText('Rangs de la section 1')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
    await user.type(screen.getByLabelText('Rangs de la section 1'), '80')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(must(onSave.mock.calls[0])[0].sections).toMatchObject([{ rows: 80 }])
  })

  it('prévient quand le rang en cours sera ramené au dernier rang du patron raccourci', async () => {
    const { user } = setup(project(110))
    expect(screen.queryByText(/ramené/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Supprimer la section 2' }))
    expect(screen.getByText(/Le rang en cours \(110\) sera ramené au rang 20/)).toBeInTheDocument()
  })

  it('ne met pas le focus sur la dernière section à l’ouverture', () => {
    setup()
    expect(screen.getByLabelText('Nom du projet')).toHaveFocus()
  })

  it('se ferme sans rien enregistrer', async () => {
    const { user, onSave, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('<EditProjectSheet /> — projet à grille', () => {
  const chartProject = createProject({ id: 'g1', name: 'Bonnet', totalRows: 48, totalStitches: 40, now: 1000 })

  it('ne propose que le nom : pas de sections ni de total', () => {
    render(<EditProjectSheet project={chartProject} onSave={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByLabelText('Nom du projet')).toHaveValue('Bonnet')
    expect(screen.queryByRole('button', { name: 'Ajouter une section' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Total/)).not.toBeInTheDocument()
  })

  it('enregistre le nouveau nom, sans sections', async () => {
    const onSave = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<EditProjectSheet project={chartProject} onSave={onSave} onClose={onClose} />)
    await user.clear(screen.getByLabelText('Nom du projet'))
    await user.type(screen.getByLabelText('Nom du projet'), 'Bonnet à torsades')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onSave).toHaveBeenCalledWith({ name: 'Bonnet à torsades' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
