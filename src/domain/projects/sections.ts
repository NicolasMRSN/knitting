/**
 * Section d'un patron écrit (« Bas devant », « Corps », « Manche »…) : un nom et un nombre de rangs.
 * Le rang suivi reste un seul compteur de tout le projet ; les sections ne servent qu'à dire où l'on
 * en est (« Corps, rang 12 sur 100 »), donc rien à remettre à zéro quand on passe de l'une à l'autre.
 */
export interface Section {
  readonly id: string
  readonly name: string
  readonly rows: number
}

export interface SectionPosition {
  readonly section: Section
  /** Rang de la section dans la liste, à partir de 0. */
  readonly index: number
  /** Rang dans la section, à partir de 1. */
  readonly rowInSection: number
}

/** Plus de rangs qu'aucun patron n'en a : au-delà, une faute de frappe. Aligné sur la limite de lecture d'une sauvegarde (data/backup.ts). */
export const MAX_TOTAL_ROWS = 10_000

const DEFAULT_SECTION_NAME = 'Section'

export function createSection(params: { id: string; name: string; rows: number }): Section {
  if (params.id === '') throw new RangeError('Une section a besoin d’un identifiant')
  if (!Number.isInteger(params.rows) || params.rows < 1 || params.rows > MAX_TOTAL_ROWS) {
    throw new RangeError(`rows doit être un entier entre 1 et ${MAX_TOTAL_ROWS}`)
  }
  return { id: params.id, name: params.name.trim() || DEFAULT_SECTION_NAME, rows: params.rows }
}

export const totalRowsOf = (sections: readonly Section[]): number =>
  sections.reduce((total, section) => total + section.rows, 0)

/** Section d'un rang du projet (à partir de 1) ; `undefined` hors du patron. */
export function locateSection(sections: readonly Section[], row: number): SectionPosition | undefined {
  if (!Number.isInteger(row) || row < 1) return undefined
  let before = 0
  for (const [index, section] of sections.entries()) {
    if (row <= before + section.rows) return { section, index, rowInSection: row - before }
    before += section.rows
  }
  return undefined
}
