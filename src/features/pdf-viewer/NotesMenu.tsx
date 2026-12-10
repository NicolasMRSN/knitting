import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'

/** Marge gardée entre le menu et le bord de l'écran. */
const SCREEN_MARGIN = 8

interface NotesMenuProps {
  /** Le bouton ⋯ : le focus lui revient à la fermeture et à la fin d'un dessin. */
  readonly buttonRef: RefObject<HTMLButtonElement | null>
  /** Nom de la note ouverte ; `undefined` sur la page (qui n'est pas une note : ni renommer, ni supprimer). */
  readonly noteName: string | undefined
  /** Une page est affichée : on peut en capturer une zone ou la dessiner. */
  readonly canWrite: boolean
  /** Hors pleine hauteur (patron écrit), la taille de l'aperçu se règle. */
  readonly canResize: boolean
  readonly onNewNote: () => void
  readonly onRename: () => void
  readonly onRemove: () => void
  readonly onAddPdf: () => void
  readonly onDraw: () => void
  readonly onResize: () => void
}

/**
 * Le menu ⋯ des notes (maquette `retours-qa-onglets-notes.html`) : tout ce qui se fait des notes et de l'aperçu
 * au même endroit, à côté des onglets. « Supprimer » demande deux touchers, le second confirme. Posé en
 * `fixed` pour sortir de l'aperçu (qui rogne) : sous le bouton, ou au-dessus s'il n'y a pas la place dessous.
 */
export function NotesMenu({ buttonRef, noteName, canWrite, canResize, onNewNote, onRename, onRemove, onAddPdf, onDraw, onResize }: NotesMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [armed, setArmed] = useState(false)

  const close = () => {
    setOpen(false)
    setArmed(false)
  }

  // Le menu se pose avant d'être peint, une fois sa hauteur connue.
  useLayoutEffect(() => {
    const button = buttonRef.current
    const menu = menuRef.current
    if (!open || !button || !menu) return
    const anchor = button.getBoundingClientRect()
    const below = anchor.bottom + 4
    const fitsBelow = below + menu.offsetHeight <= window.innerHeight - SCREEN_MARGIN
    menu.style.top = `${fitsBelow ? below : Math.max(SCREEN_MARGIN, anchor.top - 4 - menu.offsetHeight)}px`
    menu.style.right = `${Math.max(SCREEN_MARGIN, window.innerWidth - anchor.right)}px`
  }, [open, buttonRef])

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus()
    const closeOnOutsidePress = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      setOpen(false)
      setArmed(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress)
  }, [open, buttonRef])

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      // Seul le menu se ferme : ni le dessin ni la pose d'une grille ne s'annulent avec lui.
      event.stopPropagation()
      close()
      buttonRef.current?.focus()
      return
    }
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    const current = items.indexOf(document.activeElement as HTMLElement)
    const target = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 }[event.key]
    if (target === undefined || items.length === 0) return
    event.preventDefault()
    items[(target + items.length) % items.length]?.focus()
  }

  const run = (action: () => void) => () => {
    close()
    action()
  }

  const handleRemove = () => {
    if (!armed) return setArmed(true)
    run(onRemove)()
  }

  const renameLabel = noteName === undefined ? 'Renommer la note' : `Renommer « ${noteName} »`
  const removeLabel =
    noteName === undefined ? 'Supprimer la note' : armed ? `Toucher encore pour supprimer « ${noteName} »` : `Supprimer « ${noteName} »`

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="notes-menu-btn"
        aria-label="Options des notes"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div ref={menuRef} className="notes-menu" role="menu" aria-label="Options des notes" onKeyDown={handleKeyDown}>
          <MenuItem icon="＋" label="Nouvelle note" disabled={!canWrite} onClick={run(onNewNote)} />
          <MenuItem icon="✎" label={renameLabel} disabled={noteName === undefined} onClick={run(onRename)} />
          <MenuItem icon="🗑" label={removeLabel} disabled={noteName === undefined} danger armed={armed} onClick={handleRemove} />
          <hr role="separator" />
          <MenuItem icon="📄" label="Ajouter un PDF…" onClick={run(onAddPdf)} />
          <MenuItem icon="✏️" label="Dessiner sur la page" disabled={!canWrite} onClick={run(onDraw)} />
          {canResize && <MenuItem icon="⇕" label="Taille de l’aperçu" onClick={run(onResize)} />}
        </div>
      )}
    </>
  )
}

interface MenuItemProps {
  readonly icon: string
  readonly label: ReactNode
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly danger?: boolean
  readonly armed?: boolean
}

function MenuItem({ icon, label, onClick, disabled = false, danger = false, armed = false }: MenuItemProps) {
  const className = danger ? (armed ? 'danger armed' : 'danger') : undefined
  return (
    <button type="button" role="menuitem" className={className} disabled={disabled} onClick={onClick}>
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  )
}
