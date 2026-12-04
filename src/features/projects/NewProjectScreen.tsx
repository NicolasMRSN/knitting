import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { createSection, MAX_TOTAL_ROWS, type Section } from '../../domain/projects'

const MAX_NAME_LENGTH = 80
const ROWS_HINT = `Un nombre entier de rangs, de 1 à ${MAX_TOTAL_ROWS.toLocaleString('fr-FR')}.`

export interface NewProjectInput {
  readonly name: string
  readonly sections: readonly Section[]
  /** PDF du patron, s'il est déjà sur l'appareil ; `null` : on l'ajoutera plus tard depuis le suivi. */
  readonly file: File | null
}

interface NewProjectScreenProps {
  /** Crée le projet ; renvoie le message d'erreur à montrer s'il n'a pas pu l'être, `null` sinon. */
  readonly onCreate: (input: NewProjectInput) => Promise<string | null>
  readonly onClose: () => void
}

interface Draft {
  readonly key: string
  readonly name: string
  readonly rows: string
}

const newDraft = (): Draft => ({ key: crypto.randomUUID(), name: '', rows: '' })

/** Nombre de rangs saisi, ou `undefined` s'il n'est pas un entier entre 1 et le maximum. */
function parseRows(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined
  const rows = Number(text)
  return rows >= 1 && rows <= MAX_TOTAL_ROWS ? rows : undefined
}

const pluralRows = (count: number): string => `${count} ${count > 1 ? 'rangs' : 'rang'}`

/**
 * Nouveau projet à partir d'un patron écrit (sans grille) : un nom, le PDF, et les sections du patron
 * avec leur nombre de rangs. Un seul rang est suivi sur le total ; les sections disent où l'on en est.
 */
export function NewProjectScreen({ onCreate, onClose }: NewProjectScreenProps) {
  const [name, setName] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [drafts, setDrafts] = useState<readonly Draft[]>(() => [newDraft()])
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Le bouton qui a ouvert cet écran a disparu : le focus passe au titre, qui est annoncé.
  useEffect(() => headingRef.current?.focus(), [])
  const [busy, setBusy] = useState(false)
  // Garde synchrone : deux envois très rapprochés passent avant que `busy` ne soit à jour.
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const rows = drafts.map((draft) => parseRows(draft.rows))
  const total = rows.reduce<number>((sum, count) => sum + (count ?? 0), 0)
  // Un total que la sauvegarde ne saurait relire est refusé ici plutôt qu'à la restauration.
  const tooLong = total > MAX_TOTAL_ROWS
  const complete = rows.every((count) => count !== undefined) && !tooLong

  const change = (key: string, patch: Partial<Draft>) =>
    setDrafts((previous) => previous.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)))

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!complete || submitting.current) return
    submitting.current = true
    const sections = drafts.map((draft, index) => createSection({ id: crypto.randomUUID(), name: draft.name, rows: rows[index] ?? 1 }))
    setBusy(true)
    setError(null)
    const failure = await onCreate({ name, sections, file })
    // En cas de succès l'écran est remplacé : on ne touche plus à son état.
    if (failure !== null) {
      setError(failure)
      setBusy(false)
      submitting.current = false
    }
  }

  return (
    <section className="projects" aria-label="Nouveau projet">
      <header className="screen-head">
        <h1 ref={headingRef} tabIndex={-1}>
          Nouveau projet
        </h1>
        <button type="button" className="mode-button" aria-label="Fermer" disabled={busy} onClick={onClose}>
          ✕
        </button>
      </header>
      <form className="new-project" onSubmit={(event) => void submit(event)}>
        <label className="field">
          Nom du projet
          <input
            type="text"
            value={name}
            placeholder="Mon projet"
            maxLength={MAX_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="field">
          <label className="pdf-pick">
            <span>📄 {file ? 'Changer le PDF du patron' : 'Choisir le PDF du patron (facultatif)'}</span>
            <input type="file" accept="application/pdf,.pdf" className="visually-hidden" onChange={handleFile} />
          </label>
          {file && <small>{file.name}</small>}
        </div>
        <h2>Sections</h2>
        <small>Un nom et un nombre de rangs par partie du patron. Le rang suivi court sur le total.</small>
        {drafts.map((draft, index) => (
          <div className="section-row" key={draft.key}>
            <label className="field">
              Nom
              <input
                type="text"
                aria-label={`Nom de la section ${index + 1}`}
                value={draft.name}
                placeholder="Section"
                maxLength={MAX_NAME_LENGTH}
                autoFocus={drafts.length > 1 && index === drafts.length - 1}
                onChange={(event) => change(draft.key, { name: event.target.value })}
              />
            </label>
            <label className="field">
              Rangs
              <input
                type="text"
                inputMode="numeric"
                aria-label={`Rangs de la section ${index + 1}`}
                value={draft.rows}
                aria-invalid={draft.rows !== '' && rows[index] === undefined}
                aria-describedby="rows-hint"
                onChange={(event) => change(draft.key, { rows: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="section-remove"
              aria-label={`Supprimer la section ${index + 1}`}
              disabled={drafts.length === 1}
              onClick={() => setDrafts((previous) => previous.filter((other) => other.key !== draft.key))}
            >
              ✕
            </button>
          </div>
        ))}
        <button type="button" aria-label="Ajouter une section" onClick={() => setDrafts((previous) => [...previous, newDraft()])}>
          <span aria-hidden="true">＋ Ajouter une section</span>
        </button>
        <p id="rows-hint" className="field-hint">
          {ROWS_HINT}
        </p>
        <p className="total" role="status" aria-atomic="true">
          Total : {pluralRows(total)}
        </p>
        {tooLong && (
          <p className="field-hint field-error">{`Le total dépasse ${MAX_TOTAL_ROWS.toLocaleString('fr-FR')} rangs : réduisez une section.`}</p>
        )}
        {error && (
          <p role="alert" className="save-error">
            {error}
          </p>
        )}
        <button type="submit" className="primary-button" disabled={!complete || busy} aria-describedby="rows-hint">
          {busy ? 'Création…' : 'Créer le projet'}
        </button>
      </form>
    </section>
  )
}
