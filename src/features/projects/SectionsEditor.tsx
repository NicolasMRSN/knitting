import { useId, useState } from 'react'
import { createSection, MAX_TOTAL_ROWS, type Section } from '../../domain/projects'

export const MAX_NAME_LENGTH = 80
const ROWS_HINT = `Un nombre entier de rangs, de 1 à ${MAX_TOTAL_ROWS.toLocaleString('fr-FR')}. Facultatif quand il n’y a qu’une section.`

/** Une section en cours de saisie : le nombre de rangs reste du texte tant qu'il n'est pas valide. */
export interface SectionDraft {
  /** Identifiant de la section (stable d'une modification à l'autre). */
  readonly key: string
  readonly name: string
  readonly rows: string
}

export const blankDraft = (): SectionDraft => ({ key: crypto.randomUUID(), name: '', rows: '' })

/** Sans section, le formulaire garde une ligne vide : laisser ses rangs vides = pas de total. */
export const draftsOf = (sections: readonly Section[]): readonly SectionDraft[] =>
  sections.length === 0
    ? [blankDraft()]
    : sections.map((section) => ({ key: section.id, name: section.name, rows: String(section.rows) }))

/** Nombre de rangs saisi, ou `undefined` s'il n'est pas un entier entre 1 et le maximum. */
function parseRows(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) return undefined
  const rows = Number(text)
  return rows >= 1 && rows <= MAX_TOTAL_ROWS ? rows : undefined
}

export interface DraftCheck {
  /** Rangs de chaque section, `undefined` quand la saisie n'est pas valide. */
  readonly rows: readonly (number | undefined)[]
  readonly total: number
  /** Un total que la sauvegarde ne saurait relire est refusé ici plutôt qu'à la restauration. */
  readonly tooLong: boolean
  /** Une seule section sans rangs : le patron n'a pas de total, le rang se compte sans fin. */
  readonly open: boolean
  /** Toutes les sections sont valides et le total est acceptable : on peut enregistrer. */
  readonly complete: boolean
}

export function checkDrafts(drafts: readonly SectionDraft[]): DraftCheck {
  const rows = drafts.map((draft) => parseRows(draft.rows))
  const total = rows.reduce<number>((sum, count) => sum + (count ?? 0), 0)
  const tooLong = total > MAX_TOTAL_ROWS
  const open = drafts.length === 1 && drafts[0]?.rows.trim() === ''
  return { rows, total, tooLong, open, complete: open || (rows.every((count) => count !== undefined) && !tooLong) }
}

/** Les sections d'une saisie complète (voir `checkDrafts`) ; aucune quand le nombre de rangs est laissé vide. */
export const sectionsOf = (drafts: readonly SectionDraft[], check: DraftCheck): Section[] =>
  check.open ? [] : drafts.map((draft, index) => createSection({ id: draft.key, name: draft.name, rows: check.rows[index] ?? 1 }))

const pluralRows = (count: number): string => `${count} ${count > 1 ? 'rangs' : 'rang'}`

interface SectionsEditorProps {
  readonly drafts: readonly SectionDraft[]
  readonly check: DraftCheck
  readonly onChange: (drafts: readonly SectionDraft[]) => void
}

/** Les sections d'un patron écrit : un nom et un nombre de rangs chacune, avec le total. */
export function SectionsEditor({ drafts, check, onChange }: SectionsEditorProps) {
  const hintId = useId()
  // La section qu'on vient d'ajouter prend le focus ; à l'ouverture, aucune ne le prend.
  const [addedKey, setAddedKey] = useState<string | null>(null)

  const change = (key: string, patch: Partial<SectionDraft>) =>
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)))

  const add = () => {
    const draft = blankDraft()
    setAddedKey(draft.key)
    onChange([...drafts, draft])
  }

  return (
    <>
      <h2>Sections (facultatif)</h2>
      <small>
        Découpez le patron en parties (Dos, Manches…) pour voir où vous en êtes : l'écran affiche par exemple « Corps · rang 12 sur 100 ».
        Le rang suivi reste un seul, du début à la fin du patron. Sans section, le rang se compte tout simplement.
      </small>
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
              autoFocus={draft.key === addedKey}
              onChange={(event) => change(draft.key, { name: event.target.value })}
            />
          </label>
          <label className="field">
            {drafts.length === 1 ? 'Rangs (facultatif)' : 'Rangs'}
            <input
              type="text"
              inputMode="numeric"
              aria-label={`Rangs de la section ${index + 1}`}
              placeholder={drafts.length === 1 ? '—' : undefined}
              value={draft.rows}
              aria-invalid={draft.rows !== '' && check.rows[index] === undefined}
              aria-describedby={hintId}
              onChange={(event) => change(draft.key, { rows: event.target.value })}
            />
          </label>
          <button
            type="button"
            className="section-remove"
            aria-label={`Supprimer la section ${index + 1}`}
            disabled={drafts.length === 1}
            onClick={() => onChange(drafts.filter((other) => other.key !== draft.key))}
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" aria-label="Ajouter une section" onClick={add}>
        <span aria-hidden="true">＋ Ajouter une section</span>
      </button>
      <p id={hintId} className="field-hint">
        {ROWS_HINT}
      </p>
      <p className="total" role="status" aria-atomic="true">
        {check.open ? 'Pas de total : le rang se compte sans fin.' : `Total : ${pluralRows(check.total)}`}
      </p>
      {check.tooLong && (
        <p className="field-hint field-error">{`Le total dépasse ${MAX_TOTAL_ROWS.toLocaleString('fr-FR')} rangs : réduisez une section.`}</p>
      )}
    </>
  )
}
