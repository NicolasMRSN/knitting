import { useCallback, useEffect, useRef, useState } from 'react'
import { createDefaultDocumentRepository, createDefaultRepository } from './data/defaultRepository'
import { createWrittenProject } from './domain/projects'
import { importPdf } from './features/pdf-viewer/importPdf'
import { pdfjsEngine } from './features/pdf-viewer/pdfjsEngine'
import { NewProjectScreen, type NewProjectInput } from './features/projects/NewProjectScreen'
import { ProjectsScreen } from './features/projects/ProjectsScreen'
import { Tracker } from './features/tracker/Tracker'
import { PwaStatus } from './pwa/PwaStatus'
import { useDocumentTitle } from './ui/useDocumentTitle'
import { useServiceWorker } from './pwa/useServiceWorker'

const PROJECT_NOT_SAVED = "Impossible d'enregistrer ce projet : le stockage de l'appareil est indisponible ou plein."

/** Écran affiché : le suivi, la liste des projets, ou la création. */
type View = 'tracker' | 'projects' | 'new'

export function App() {
  const [repository] = useState(createDefaultRepository)
  const [documentRepository] = useState(createDefaultDocumentRepository)
  const serviceWorker = useServiceWorker()
  const [view, setView] = useState<View>('tracker')
  // Projet que le suivi affiche (absent : le plus récent). Le suivi reste monté pendant qu'on regarde la liste :
  // la page du PDF, le dessin en cours ou une feuille ouverte sont encore là au retour.
  const [openId, setOpenId] = useState<string | undefined>(undefined)
  const trackerRef = useRef<HTMLDivElement>(null)
  const previousView = useRef<View>('tracker')
  // Au retour au suivi, le bouton qui a ouvert la liste reprend le focus (celui de la liste a disparu).
  useEffect(() => {
    if (view === 'tracker' && previousView.current !== 'tracker') {
      trackerRef.current?.querySelector<HTMLElement>('[aria-label="Mes projets"]')?.focus()
    }
    previousView.current = view
  }, [view])
  // Projet affiché dans le suivi : la liste le marque « ouvert », et « Fermer » y revient.
  const [current, setCurrent] = useState<{ readonly id: string; readonly name: string } | undefined>(undefined)
  const currentId = current?.id
  const handleProjectLoaded = useCallback((id: string, name: string) => setCurrent({ id, name }), [])
  useDocumentTitle(view === 'projects' ? 'Mes projets' : view === 'new' ? 'Nouveau projet' : current?.name)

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
      setOpenId(id)
      setView('tracker')
      return null
    },
    [repository, documentRepository],
  )

  return (
    <main>
      <div ref={trackerRef} hidden={view !== 'tracker'}>
        <Tracker
          key={openId ?? 'latest'}
          repository={repository}
          documentRepository={documentRepository}
          pdfEngine={pdfjsEngine}
          projectId={openId}
          onProjectLoaded={handleProjectLoaded}
          onShowProjects={() => setView('projects')}
        />
      </div>
      {view === 'projects' && (
        <ProjectsScreen
          repository={repository}
          documentRepository={documentRepository}
          currentId={currentId}
          onOpen={(projectId) => {
            // Le projet déjà affiché garde son suivi monté ; un autre le remplace.
            if (projectId !== currentId) setOpenId(projectId)
            setView('tracker')
          }}
          onNew={() => setView('new')}
          onClose={() => setView('tracker')}
        />
      )}
      {view === 'new' && <NewProjectScreen onCreate={createProject} onClose={() => setView('projects')} />}
      <PwaStatus {...serviceWorker} />
    </main>
  )
}
