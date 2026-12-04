import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import type { Section } from '../../domain/projects'
import { blankDraft, checkDrafts, MAX_NAME_LENGTH, SectionsEditor, sectionsOf, type SectionDraft } from './SectionsEditor'

export interface NewProjectInput {
  readonly name: string
  readonly sections: readonly Section[]
  /** PDF du patron, s'il est déjà sur l'appareil ; `null` : on l'ajoutera plus tard depuis le suivi. */
  readonly file: File | null
}

interface NewProjectScreenProps {
  /** Nom proposé au départ (le patron choisi sur Ravelry) ; on peut le changer. */
  readonly initialName?: string
  /** Crée le projet ; renvoie le message d'erreur à montrer s'il n'a pas pu l'être, `null` sinon. */
  readonly onCreate: (input: NewProjectInput) => Promise<string | null>
  readonly onClose: () => void
}

/**
 * Nouveau projet à partir d'un patron écrit (sans grille) : un nom, le PDF, et les sections du patron
 * avec leur nombre de rangs. Un seul rang est suivi sur le total ; les sections disent où l'on en est.
 */
export function NewProjectScreen({ initialName = '', onCreate, onClose }: NewProjectScreenProps) {
  const [name, setName] = useState(initialName)
  const [file, setFile] = useState<File | null>(null)
  const [drafts, setDrafts] = useState<readonly SectionDraft[]>(() => [blankDraft()])
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Le bouton qui a ouvert cet écran a disparu : le focus passe au titre, qui est annoncé.
  useEffect(() => headingRef.current?.focus(), [])
  const [busy, setBusy] = useState(false)
  // Garde synchrone : deux envois très rapprochés passent avant que `busy` ne soit à jour.
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)

  const check = checkDrafts(drafts)

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!check.complete || submitting.current) return
    submitting.current = true
    const sections = sectionsOf(drafts, check)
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
        <SectionsEditor drafts={drafts} check={check} onChange={setDrafts} />
        {error && (
          <p role="alert" className="save-error">
            {error}
          </p>
        )}
        <button type="submit" className="primary-button" disabled={!check.complete || busy}>
          {busy ? 'Création…' : 'Créer le projet'}
        </button>
      </form>
    </section>
  )
}
