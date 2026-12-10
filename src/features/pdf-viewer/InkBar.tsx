import { useState } from 'react'
import { INK_COLORS, nextInkSize, type InkSize } from '../../domain/documents'

/** `hand` : on ne dessine pas, un doigt déplace la page (le dessin n'est pas le seul moyen de la bouger). */
export type InkTool = 'pen' | 'highlighter' | 'eraser' | 'hand'

export interface InkSettings {
  readonly tool: InkTool
  readonly size: InkSize
  readonly color: string
}

/** Stylo rouge moyen : visible sur un patron imprimé, et rien à régler pour un simple trait. */
export const DEFAULT_INK: InkSettings = { tool: 'pen', size: 'medium', color: INK_COLORS[1] }

/** Nom des couleurs de la palette, dans l'ordre de `INK_COLORS`. */
const COLOR_NAMES = ['Noir', 'Rouge', 'Bleu', 'Vert', 'Jaune'] as const
const SIZE_NAMES: Record<InkSize, string> = { fine: 'fin', medium: 'moyen', thick: 'épais' }
const SIZE_DOT_PX: Record<InkSize, number> = { fine: 4, medium: 8, thick: 14 }

/** Stylo et surligneur ont une couleur et une épaisseur ; la gomme et la main n'en ont pas. */
const isPenLike = (tool: InkTool): boolean => tool === 'pen' || tool === 'highlighter'

const TOOLS: readonly { readonly tool: InkTool; readonly label: string; readonly icon: string }[] = [
  { tool: 'pen', label: 'Stylo', icon: '✏️' },
  { tool: 'highlighter', label: 'Surligneur', icon: '🖍' },
  { tool: 'eraser', label: 'Gomme', icon: '⌫' },
  { tool: 'hand', label: 'Déplacer la page', icon: '✋' },
]

interface InkBarProps {
  readonly settings: InkSettings
  readonly canUndo: boolean
  readonly canClear: boolean
  readonly onChange: (settings: InkSettings) => void
  readonly onUndo: () => void
  readonly onClear: () => void
  readonly onDone: () => void
}

/**
 * Outils de dessin, à la place des pastilles du conteneur de notes tant qu'on dessine. Tout est un
 * bouton (jamais un geste seul) ; effacer toute la page demande deux appuis.
 */
export function InkBar({ settings, canUndo, canClear, onChange, onUndo, onClear, onDone }: InkBarProps) {
  const [clearArmed, setClearArmed] = useState(false)

  const change = (next: InkSettings) => {
    setClearArmed(false)
    onChange(next)
  }

  return (
    <div className="ink-bar" role="toolbar" aria-label="Outils de dessin">
      <div className="ink-group" role="group" aria-label="Outil">
        {TOOLS.map(({ tool, label, icon }) => (
          <button
            key={tool}
            type="button"
            className="ink-btn"
            aria-label={label}
            aria-pressed={settings.tool === tool}
            onClick={() => change({ ...settings, tool })}
          >
            <span aria-hidden="true">{icon}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="ink-btn"
        aria-label={`Épaisseur : ${SIZE_NAMES[settings.size]}. Changer`}
        disabled={!isPenLike(settings.tool)}
        onClick={() => change({ ...settings, size: nextInkSize(settings.size) })}
      >
        <span className="ink-size" aria-hidden="true" style={{ width: SIZE_DOT_PX[settings.size], height: SIZE_DOT_PX[settings.size] }} />
      </button>
      <button
        type="button"
        className="ink-btn"
        aria-label="Annuler le dernier trait"
        disabled={!canUndo}
        onClick={() => {
          setClearArmed(false)
          onUndo()
        }}
      >
        <span aria-hidden="true">↶</span>
      </button>
      <button
        type="button"
        className={`ink-btn ink-clear${clearArmed ? ' armed' : ''}`}
        aria-label={clearArmed ? 'Sûr ? Tout effacer sur cette page' : 'Tout effacer sur cette page'}
        disabled={!canClear}
        onClick={() => {
          if (!clearArmed) return setClearArmed(true)
          setClearArmed(false)
          onClear()
        }}
      >
        <span aria-hidden="true">{clearArmed ? 'Sûr ?' : '🗑'}</span>
      </button>
      <button type="button" className="ink-btn ink-done" aria-label="Terminer le dessin" onClick={onDone}>
        <span aria-hidden="true">✓</span>
      </button>
      <div className="ink-group ink-colors" role="group" aria-label="Couleur">
        {INK_COLORS.map((color, index) => (
          <button
            key={color}
            type="button"
            className="ink-btn ink-color"
            aria-label={COLOR_NAMES[index] ?? color}
            aria-pressed={isPenLike(settings.tool) && settings.color === color}
            // Choisir une couleur depuis la gomme ou la main, c'est vouloir dessiner : on reprend le stylo.
            onClick={() => change({ tool: isPenLike(settings.tool) ? settings.tool : 'pen', size: settings.size, color })}
          >
            <span className="ink-swatch" aria-hidden="true" style={{ background: color }} />
          </button>
        ))}
      </div>
    </div>
  )
}
