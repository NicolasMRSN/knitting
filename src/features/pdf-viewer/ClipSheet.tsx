import { useState, type FormEvent } from 'react'
import type { Clip } from '../../domain/documents'
import { Sheet } from '../../ui/Sheet'

interface ClipSheetProps {
  /** Absent : on enregistre une nouvelle capture ; présent : on renomme ou supprime celle-ci. */
  readonly clip?: Clip
  /** Nom proposé pour une nouvelle capture. */
  readonly suggestedName: string
  readonly onSave: (name: string) => void
  /** Seulement pour une capture existante. */
  readonly onRemove?: () => void
  readonly onClose: () => void
}

/** Fiche d'une capture de zone : la nommer, ou la renommer / la supprimer (en deux taps, jamais par accident). */
export function ClipSheet({ clip, suggestedName, onSave, onRemove, onClose }: ClipSheetProps) {
  const [name, setName] = useState(clip?.name ?? suggestedName)
  const [armed, setArmed] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSave(name)
  }

  const handleRemove = () => {
    if (!armed) return setArmed(true)
    onRemove?.()
  }

  return (
    <Sheet title={clip ? 'Modifier la note' : 'Nouvelle note'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="sheet-form">
        <label>
          Nom
          <input type="text" value={name} maxLength={30} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="sheet-info">
          {clip ? 'Renommer ou supprimer cette note.' : 'La zone actuellement affichée sera enregistrée comme capture.'}
        </p>
        {clip && onRemove && (
          <div className="sheet-secondary">
            <button type="button" className={armed ? 'danger armed' : 'danger'} onClick={handleRemove}>
              {armed ? 'Confirmer la suppression' : '🗑 Supprimer'}
            </button>
          </div>
        )}
        <div className="sheet-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary">
            Enregistrer
          </button>
        </div>
      </form>
    </Sheet>
  )
}
