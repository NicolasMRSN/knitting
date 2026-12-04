import { useState, type FormEvent } from 'react'
import type { Project, Section } from '../../domain/projects'
import { Sheet } from '../../ui/Sheet'
import { checkDrafts, draftsOf, MAX_NAME_LENGTH, SectionsEditor, sectionsOf, type SectionDraft } from './SectionsEditor'

export interface ProjectChanges {
  readonly name: string
  readonly sections: readonly Section[]
}

interface EditProjectSheetProps {
  /** Un patron écrit : c'est lui qui a des sections. */
  readonly project: Project
  readonly onSave: (changes: ProjectChanges) => void
  readonly onClose: () => void
}

/** Modifier le nom et les sections d'un patron écrit. Le rang en cours ne bouge pas, sauf s'il sort du patron raccourci. */
export function EditProjectSheet({ project, onSave, onClose }: EditProjectSheetProps) {
  const [name, setName] = useState(project.name)
  const [drafts, setDrafts] = useState<readonly SectionDraft[]>(() => draftsOf(project.sections ?? []))
  const check = checkDrafts(drafts)
  const { row } = project.tracker
  const cut = check.complete && check.total < row

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!check.complete) return
    onSave({ name, sections: sectionsOf(drafts, check) })
    onClose()
  }

  return (
    <Sheet title="Modifier le projet" onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label className="field">
          Nom du projet
          <input type="text" value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <SectionsEditor drafts={drafts} check={check} onChange={setDrafts} />
        {cut && (
          <p role="status" className="field-hint">
            Le rang en cours ({row}) sera ramené au rang {check.total}, le dernier du patron.
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={!check.complete}>
            Enregistrer
          </button>
        </div>
      </form>
    </Sheet>
  )
}
