import { useRef, type KeyboardEvent } from 'react'

export interface NotesTab {
  readonly id: string
  /** Pictogramme décoratif, lu par personne : le nom de l'onglet est son libellé. */
  readonly icon: string
  readonly label: string
  readonly selected: boolean
}

interface NotesTabListProps {
  /** Nom de la rangée, lu par les lecteurs d'écran (« PDF du patron », « Notes »). */
  readonly label: string
  /** `pdf` : liseré orange (les PDF du patron) ; `note` : liseré vert (la page et les notes du PDF ouvert). */
  readonly accent: 'pdf' | 'note'
  readonly tabs: readonly NotesTab[]
  readonly onSelect: (id: string) => void
}

/**
 * Une rangée d'onglets de l'aperçu du bas (maquette `retours-qa-onglets-notes.html`) : l'onglet ouvert est blanc,
 * plus haut, avec un liseré de couleur ; les autres sont grisés. Un seul onglet se tabule (celui qui est ouvert) ;
 * les flèches, Début et Fin passent de l'un à l'autre, la touche Entrée ou Espace ouvre celui qui a le focus.
 */
export function NotesTabList({ label, accent, tabs, onSelect }: NotesTabListProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = tabs.findIndex((tab) => tab.selected)
  const tabbableIndex = selectedIndex === -1 ? 0 : selectedIndex

  const focusTab = (index: number) => refs.current[(index + tabs.length) % tabs.length]?.focus()

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
    if (target === undefined) return
    event.preventDefault()
    focusTab(target)
  }

  return (
    <div className="notes-tabscroll">
      <div className="notes-tablist" role="tablist" aria-label={label} data-accent={accent}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              refs.current[index] = element
            }}
            type="button"
            role="tab"
            className="notes-tab"
            aria-selected={tab.selected}
            tabIndex={index === tabbableIndex ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="notes-tab-icon" aria-hidden="true">
              {tab.icon}
            </span>
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  )
}
