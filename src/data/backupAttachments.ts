import type { Clip, DocumentRepository, Stroke } from '../domain/documents'
import type { Project } from '../domain/projects'
import type { BackupAttachments, BackupDocument } from './backup'

/**
 * Pont entre la sauvegarde JSON et les dépôts de PDF : on y lit ce qu'il faut exporter, on y
 * range ce qu'on importe. La règle est la même que pour les projets : l'existant l'emporte, on
 * n'ajoute que ce qui manque (ADR-0005), donc rien de ce que l'utilisatrice a fait ici n'est écrasé.
 */

export async function exportAttachments(
  projects: readonly Project[],
  repository: DocumentRepository,
): Promise<BackupAttachments> {
  const documents: BackupDocument[] = []
  const clips: Clip[] = []
  const strokes: Stroke[] = []
  for (const project of projects) {
    for (const document of await repository.listByProject(project.id)) {
      const data = await repository.data(document.id)
      // Sans ses octets, un PDF n'est pas restaurable : on ne l'exporte pas, ni ses captures.
      if (data === undefined) continue
      documents.push({ document, data })
      clips.push(...(await repository.listClips(document.id)))
      strokes.push(...(await repository.listStrokes(document.id)))
    }
  }
  return { documents, clips, strokes }
}

export interface ImportedAttachments {
  readonly documentsAdded: number
  readonly clipsAdded: number
  readonly strokesAdded: number
}

export async function importAttachments(
  incoming: BackupAttachments,
  repository: DocumentRepository,
): Promise<ImportedAttachments> {
  // PDF « à nous » : déjà là sous le même projet, ou ajoutés ici. Un identifiant pris par un AUTRE
  // projet est une collision : on ne touche à rien, et ses captures ne s'y accrochent pas.
  const ownDocuments = new Set<string>()
  for (const projectId of new Set(incoming.documents.map(({ document }) => document.projectId))) {
    for (const document of await repository.listByProject(projectId)) ownDocuments.add(document.id)
  }

  let documentsAdded = 0
  for (const { document, data } of incoming.documents) {
    if (ownDocuments.has(document.id) || (await repository.hasDocument(document.id))) continue
    await repository.add(document, data)
    ownDocuments.add(document.id)
    documentsAdded += 1
  }

  let clipsAdded = 0
  for (const clip of incoming.clips) {
    if (!ownDocuments.has(clip.documentId) || (await repository.hasClip(clip.id))) continue
    await repository.saveClip(clip)
    clipsAdded += 1
  }
  let strokesAdded = 0
  for (const stroke of incoming.strokes) {
    if (!ownDocuments.has(stroke.documentId) || (await repository.hasStroke(stroke.id))) continue
    await repository.saveStroke(stroke)
    strokesAdded += 1
  }
  return { documentsAdded, clipsAdded, strokesAdded }
}
