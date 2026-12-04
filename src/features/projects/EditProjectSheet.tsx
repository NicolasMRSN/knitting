import { useState, type FormEvent } from 'react'
import { showsChart, type Project, type Section } from '../../domain/projects'
import { Sheet } from '../../ui/Sheet'
import { checkDrafts, draftsOf, MAX_NAME_LENGTH, SectionsEditor, sectionsOf, type SectionDraft } from './SectionsEditor'

export interface ProjectChanges {
  readonly name: string
  /** Absentes pour un projet à grille : il n'a que son nom à changer. */
  readonly sections?: readonly Section[]
}

interface EditProjectSheetProps {
  /** Un patron écrit a un nom et des sections ; un projet à grille, seulement un nom. */
  readonly project: Project
  readonly onSave: (changes: ProjectChanges) => void
  readonly onClose: () => void
}

/** Modifier le nom d'un projet et, pour un patron écrit, ses sections. Le rang en cours ne bouge pas, sauf s'il sort du patron raccourci. */
export function EditProjectSheet({ project, onSave, onClose }: EditProjectSheetProps) {
  const [name, setName] = useState(project.name)
  const [drafts, setDrafts] = useState<readonly SectionDraft[]>(() => draftsOf(project.sections ?? []))
  const check = checkDrafts(drafts)
  const withSections = !showsChart(project)
  const complete = !withSections || check.complete
  const { row } = project.tracker
  const cut = withSections && check.complete && check.total < row

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!complete) return
    onSave(withSections ? { name, sections: sectionsOf(drafts, check) } : { name })
    onClose()
  }

  return (
    <Sheet title="Modifier le projet" onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label className="field">
          Nom du projet
          <input type="text" value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        {withSections && <SectionsEditor drafts={drafts} check={check} onChange={setDrafts} />}
        {cut && (
          <p role="status" className="field-hint">
            Le rang en cours ({row}) sera ramené au rang {check.total}, le dernier du patron.
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={!complete}>
            Enregistrer
          </button>
        </div>
      </form>
    </Sheet>
  )
}
