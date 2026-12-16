import { useState } from 'react'
import {
  applySample,
  deleteSelected,
  initialSession,
  pickColor,
  selectMarker,
  tapCell,
  toggleManual,
  updateMarker,
  type Chart,
  type MagicMarker,
  type MagicSession,
  type Overrides,
} from '../../domain/charts'
import { nextFreeColor, symbolName } from './symbols'

export interface MagicChanges {
  readonly markers?: readonly MagicMarker[]
  readonly overrides?: Overrides
}

interface UseMagicEditorOptions {
  readonly chart: Chart
  readonly markers: readonly MagicMarker[]
  readonly overrides: Overrides
  readonly onChange: (changes: MagicChanges) => void
}

export interface MagicEditor {
  readonly session: MagicSession
  /** Texte du champ « Nom du marqueur ». */
  readonly nameDraft: string
  /** Suppression armée : le prochain tap sur la corbeille confirme. */
  readonly armed: boolean
  readonly tapCell: (cell: { readonly row: number; readonly stitch: number }) => void
  readonly select: (id: string | null) => void
  readonly chooseColor: (color: string) => void
  /** Opacité du marqueur sélectionné, en pourcentage. */
  readonly setOpacity: (opacity: number) => void
  readonly rename: (name: string) => void
  readonly apply: () => void
  readonly toggleManual: () => void
  readonly remove: () => void
}

/**
 * Relie la session pure (`domain/charts/magicSession`) à l'état de l'écran : brouillon du nom,
 * confirmation de suppression, et envoi des marqueurs / corrections modifiés au Projet.
 */
export function useMagicEditor({ chart, markers, overrides, onChange }: UseMagicEditorOptions): MagicEditor {
  const [session, setSession] = useState(() => initialSession(nextFreeColor(markers)))
  const [nameDraft, setNameDraft] = useState('')
  const [armed, setArmed] = useState(false)

  const nameOf = (id: string | null) => markers.find((marker) => marker.id === id)?.name ?? ''

  const handleTap = (cell: { readonly row: number; readonly stitch: number }) => {
    const result = tapCell(session, chart, markers, overrides, cell.row, cell.stitch)
    setSession(result.session)
    setArmed(false)
    if (result.overrides !== overrides) return onChange({ overrides: result.overrides })
    setNameDraft('')
  }

  const select = (id: string | null) => {
    setSession(selectMarker(session, id))
    setNameDraft(nameOf(id))
    setArmed(false)
  }

  const chooseColor = (color: string) => {
    const result = pickColor(session, markers, color)
    setSession(result.session)
    if (result.markers !== markers) onChange({ markers: result.markers })
  }

  const rename = (name: string) => {
    setNameDraft(name)
    if (session.selectedId !== null) onChange({ markers: updateMarker(markers, session.selectedId, { name }) })
  }

  const setOpacity = (opacity: number) => {
    if (session.selectedId !== null) onChange({ markers: updateMarker(markers, session.selectedId, { opacity }) })
  }

  const apply = () => {
    if (session.sample === null) return
    const name = nameDraft.trim() || symbolName(session.sample.symbolId)
    const result = applySample(session, markers, name, crypto.randomUUID())
    setSession(result.session)
    setNameDraft(result.markers.find((marker) => marker.id === result.session.selectedId)?.name ?? '')
    onChange({ markers: result.markers })
  }

  const handleToggleManual = () => {
    setSession(toggleManual(session))
    setArmed(false)
  }

  const remove = () => {
    if (!armed) return setArmed(true)
    const result = deleteSelected(session, markers, overrides)
    setSession(result.session)
    setNameDraft('')
    setArmed(false)
    onChange({ markers: result.markers, overrides: result.overrides })
  }

  return {
    session,
    nameDraft,
    armed,
    tapCell: handleTap,
    select,
    chooseColor,
    setOpacity,
    rename,
    apply,
    toggleManual: handleToggleManual,
    remove,
  }
}
