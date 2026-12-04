/**
 * Documents d'un projet : les PDF du patron (ADR-0003). Le PDF d'origine n'est jamais modifié ;
 * on ne garde ici que ses métadonnées, les octets vivent à part (`DocumentRepository`).
 * Logique pure : pas de pdf.js, pas de DOM, pas d'horloge cachée.
 */
import type { Frame, Size, View } from '../charts'
import type { Clip } from './clip'
import type { Stroke } from './ink'

export interface PatternDocument {
  readonly id: string
  readonly projectId: string
  readonly name: string
  readonly pageCount: number
  readonly addedAt: number
}

export type NotesSize = 'min' | 'small' | 'large'

const DEFAULT_NAME = 'Patron'
const PDF_EXTENSION = /\.pdf$/i

export function createDocument(params: {
  id: string
  projectId: string
  fileName: string
  pageCount: number
  now: number
}): PatternDocument {
  if (params.id === '' || params.projectId === '') {
    throw new RangeError('Un document a besoin d’un identifiant et d’un projet')
  }
  if (!Number.isInteger(params.pageCount) || params.pageCount < 1) {
    throw new RangeError('Un PDF a au moins une page')
  }
  return {
    id: params.id,
    projectId: params.projectId,
    name: params.fileName.trim().replace(PDF_EXTENSION, '').trim() || DEFAULT_NAME,
    pageCount: params.pageCount,
    addedAt: params.now,
  }
}

export const clampPage = (page: number, pageCount: number): number =>
  Math.max(1, Math.min(pageCount, page))

export const stepPage = (page: number, pageCount: number, delta: number): number =>
  clampPage(page + delta, pageCount)

const NEXT_SIZE: Record<NotesSize, NotesSize> = { small: 'large', large: 'min', min: 'small' }

export const nextNotesSize = (size: NotesSize): NotesSize => NEXT_SIZE[size]

/**
 * Une page est « une image d'une seule case » : on réutilise la géométrie de la grille
 * (zoom, déplacement, pincement) sans la dupliquer.
 */
export function pageFrame(page: Size, viewport: Size): Frame {
  return { geometry: { cols: 1, rows: 1, cellWidth: page.width, cellHeight: page.height }, viewport }
}

/** Vue de départ d'une page : le texte remplit la largeur du conteneur, en haut de la page. */
export function fitWidthView(frame: Frame): View {
  return { scale: frame.viewport.width / frame.geometry.cellWidth, x: 0, y: 0 }
}

/** Interface déclarée dans le domaine ; `data/` l'implémente (Dexie, mémoire). Les octets restent à part. */
export interface DocumentRepository {
  listByProject(projectId: string): Promise<readonly PatternDocument[]>
  add(document: PatternDocument, data: ArrayBuffer): Promise<void>
  /** Octets du PDF d'origine, tels qu'ajoutés. */
  data(id: string): Promise<ArrayBuffer | undefined>
  /** Un identifiant est-il déjà pris (par n'importe quel projet) ? Sans lire les octets. */
  hasDocument(id: string): Promise<boolean>
  /** Supprime le document, ses octets, ses captures et ses gribouillis. */
  remove(id: string): Promise<void>
  /** Captures de zone d'un document, de la plus ancienne à la plus récente. */
  listClips(documentId: string): Promise<readonly Clip[]>
  /** Ajoute ou remplace (renommer) une capture. */
  saveClip(clip: Clip): Promise<void>
  removeClip(id: string): Promise<void>
  /** Une capture porte-t-elle déjà cet identifiant (sous n'importe quel document) ? */
  hasClip(id: string): Promise<boolean>
  /** Gribouillis d'un document, du plus ancien au plus récent (celui du dessus). */
  listStrokes(documentId: string): Promise<readonly Stroke[]>
  saveStroke(stroke: Stroke): Promise<void>
  removeStroke(id: string): Promise<void>
  /** Un trait porte-t-il déjà cet identifiant (sous n'importe quel document) ? */
  hasStroke(id: string): Promise<boolean>
  /** Efface tous les traits d'une page du document, et d'elle seule. */
  clearPage(documentId: string, page: number): Promise<void>
}

const MIN_RENDER_SCALE = 1
const MAX_RENDER_SCALE = 4
const RENDER_STEP = 0.5

/**
 * Échelle à laquelle dessiner le canvas d'une page pour qu'elle reste nette au zoom courant
 * (`viewScale` × densité de pixels), par paliers, bornée pour ménager la mémoire d'un téléphone.
 */
export function renderScale(viewScale: number, pixelRatio: number): number {
  const wanted = Math.ceil((viewScale * pixelRatio) / RENDER_STEP) * RENDER_STEP
  return Math.max(MIN_RENDER_SCALE, Math.min(MAX_RENDER_SCALE, wanted))
}
