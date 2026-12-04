import { useCallback, useState } from 'react'
import { createDefaultDocumentRepository, createDefaultRepository } from './data/defaultRepository'
import { createWrittenProject } from './domain/projects'
import { importPdf } from './features/pdf-viewer/importPdf'
import { pdfjsEngine } from './features/pdf-viewer/pdfjsEngine'
import { NewProjectScreen, type NewProjectInput } from './features/projects/NewProjectScreen'
import { ProjectsScreen } from './features/projects/ProjectsScreen'
import { Tracker } from './features/tracker/Tracker'
import { PwaStatus } from './pwa/PwaStatus'
import { useServiceWorker } from './pwa/useServiceWorker'

const PROJECT_NOT_SAVED = "Impossible d'enregistrer ce projet : le stockage de l'appareil est indisponible ou plein."

/** Écran affiché : le suivi (d'un projet précis, sinon le plus récent), la liste des projets, ou la création. */
type View = { readonly kind: 'tracker'; readonly projectId?: string | undefined } | { readonly kind: 'projects' } | { readonly kind: 'new' }

export function App() {
  const [repository] = useState(createDefaultRepository)
  const [documentRepository] = useState(createDefaultDocumentRepository)
  const serviceWorker = useServiceWorker()
  const [view, setView] = useState<View>({ kind: 'tracker' })
  // Projet affiché dans le suivi : la liste le marque « ouvert », et « Fermer » y revient.
  const [currentId, setCurrentId] = useState<string | undefined>(undefined)

  const createProject = useCallback(
    async ({ name, sections, file }: NewProjectInput): Promise<string | null> => {
      const id = crypto.randomUUID()
      // Le PDF d'abord : un fichier illisible doit empêcher la création, pas laisser un projet vide derrière.
      let documentId: string | undefined
      if (file) {
        const imported = await importPdf({ file, projectId: id, repository: documentRepository, engine: pdfjsEngine })
        if (!imported.ok) return imported.error
        documentId = imported.document.id
      }
      try {
        await repository.save(createWrittenProject({ id, name, sections, now: Date.now() }))
      } catch {
        if (documentId) await documentRepository.remove(documentId).catch(() => undefined)
        return PROJECT_NOT_SAVED
      }
      setView({ kind: 'tracker', projectId: id })
      return null
    },
    [repository, documentRepository],
  )

  return (
    <main>
      {view.kind === 'tracker' && (
        <Tracker
          key={view.projectId ?? 'latest'}
          repository={repository}
          documentRepository={documentRepository}
          pdfEngine={pdfjsEngine}
          projectId={view.projectId}
          onProjectLoaded={setCurrentId}
          onShowProjects={() => setView({ kind: 'projects' })}
        />
      )}
      {view.kind === 'projects' && (
        <ProjectsScreen
          repository={repository}
          documentRepository={documentRepository}
          currentId={currentId}
          onOpen={(projectId) => setView({ kind: 'tracker', projectId })}
          onNew={() => setView({ kind: 'new' })}
          onClose={() => setView({ kind: 'tracker', projectId: currentId })}
        />
      )}
      {view.kind === 'new' && <NewProjectScreen onCreate={createProject} onClose={() => setView({ kind: 'projects' })} />}
      <PwaStatus {...serviceWorker} />
    </main>
  )
}
