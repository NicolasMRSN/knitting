import { useCallback, useEffect, useRef, useState } from 'react'
import { appConfig } from './config'
import { createDefaultDocumentRepository, createDefaultRepository } from './data/defaultRepository'
import type { PatternSource } from './domain/patternsource'
import { createWrittenProject } from './domain/projects'
import type { Message, RestoreResult } from './features/backup/backupService'
import { createDefaultDropbox, type Dropbox } from './features/dropbox/defaultDropbox'
import { DropboxScreen } from './features/dropbox/DropboxScreen'
import { isDropboxReturn, useDropboxReturn } from './features/dropbox/useDropboxReturn'
import { importPdf } from './features/pdf-viewer/importPdf'
import type { PdfEngine } from './features/pdf-viewer/pdfEngine'
import { pdfjsEngine } from './features/pdf-viewer/pdfjsEngine'
import { NewProjectScreen, type NewProjectInput } from './features/projects/NewProjectScreen'
import { ProjectsScreen } from './features/projects/ProjectsScreen'
import { createRavelrySource } from './features/ravelry/ravelryClient'
import { RavelryScreen } from './features/ravelry/RavelryScreen'
import { Tracker } from './features/tracker/Tracker'
import { PwaStatus } from './pwa/PwaStatus'
import { useDocumentTitle } from './ui/useDocumentTitle'
import { useServiceWorker } from './pwa/useServiceWorker'

const PROJECT_NOT_SAVED = "Impossible d'enregistrer ce projet : le stockage de l'appareil est indisponible ou plein."
const NO_PROJECT_OPEN = "Aucun projet n'est ouvert : ouvrez ou créez un projet pour y ajouter ce PDF."
const DROPBOX_CONNECTED: Message = { kind: 'ok', text: 'Connecté à Dropbox.' }
const DROPBOX_FAILED: Message = {
  kind: 'error',
  text: "La connexion à Dropbox n'a pas abouti : l'autorisation a été refusée ou a expiré. Vous pouvez réessayer.",
}

/** Écran affiché : le suivi, la liste des projets, la création, Ravelry ou Dropbox. */
type View = 'tracker' | 'projects' | 'new' | 'ravelry' | 'dropbox'

const TITLES: Partial<Record<View, string>> = { projects: 'Mes projets', new: 'Nouveau projet', ravelry: 'Ravelry', dropbox: 'Dropbox' }

interface AppProps {
  /** Source de patrons ; `null` : Ravelry n'est pas proposé. Par défaut, celle que la configuration décrit. */
  readonly ravelry?: PatternSource | null
  /** Dropbox ; `null` : non proposé. Par défaut, celui que la configuration décrit. */
  readonly dropbox?: Dropbox | null
  readonly pdfEngine?: PdfEngine
}

export function App({ ravelry, dropbox, pdfEngine = pdfjsEngine }: AppProps = {}) {
  const [repository] = useState(createDefaultRepository)
  const [documentRepository] = useState(createDefaultDocumentRepository)
  const [ravelrySource] = useState(() =>
    ravelry !== undefined ? ravelry : appConfig.ravelryProxyUrl === null ? null : createRavelrySource({ baseUrl: appConfig.ravelryProxyUrl }),
  )
  const [dropboxClient] = useState(() => (dropbox !== undefined ? dropbox : createDefaultDropbox(appConfig.dropboxAppKey)))
  const serviceWorker = useServiceWorker()
  // Au retour de Dropbox (l'adresse porte le code d'autorisation), on atterrit directement sur son écran.
  const [view, setView] = useState<View>(() => (dropboxClient && isDropboxReturn(window.location.search) ? 'dropbox' : 'tracker'))
  // Projet que le suivi affiche (absent : le plus récent). Le suivi reste monté pendant qu'on regarde la liste :
  // la page du PDF, le dessin en cours ou une feuille ouverte sont encore là au retour.
  const [openId, setOpenId] = useState<string | undefined>(undefined)
  // Change quand une restauration ou un PDF de Dropbox a touché au stockage : le suivi se relit.
  const [trackerVersion, setTrackerVersion] = useState(0)
  // Nom proposé à la création d'un projet (le patron choisi sur Ravelry).
  const [suggestedName, setSuggestedName] = useState('')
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
  useDocumentTitle((view === 'tracker' ? undefined : TITLES[view]) ?? current?.name)

  // Retour de Dropbox après l'autorisation : l'échange du code se termine ici, l'écran s'ouvre avec le résultat.
  const dropboxReturn = useDropboxReturn(dropboxClient?.auth ?? null)

  const createProject = useCallback(
    async ({ name, sections, file }: NewProjectInput): Promise<string | null> => {
      const id = crypto.randomUUID()
      // Le PDF d'abord : un fichier illisible doit empêcher la création, pas laisser un projet vide derrière.
      let documentId: string | undefined
      if (file) {
        const imported = await importPdf({ file, projectId: id, repository: documentRepository, engine: pdfEngine })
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
      setSuggestedName('')
      setView('tracker')
      return null
    },
    [repository, documentRepository, pdfEngine],
  )

  /** Un PDF choisi dans Dropbox rejoint le projet ouvert ; le message d'erreur, s'il y en a un, revient à l'écran. */
  const addDropboxPdf = useCallback(
    async (name: string, data: ArrayBuffer): Promise<string | null> => {
      if (!currentId) return NO_PROJECT_OPEN
      const file = new File([data], name, { type: 'application/pdf' })
      const imported = await importPdf({ file, projectId: currentId, repository: documentRepository, engine: pdfEngine })
      if (!imported.ok) return imported.error
      setTrackerVersion((version) => version + 1)
      return null
    },
    [currentId, documentRepository, pdfEngine],
  )

  const handleRestored = useCallback((result: RestoreResult) => {
    // Le projet restauré le plus récent s'ouvre ; sans lui, on relit simplement le projet affiché.
    if (result.imported) setOpenId(result.imported.id)
    setTrackerVersion((version) => version + 1)
  }, [])

  return (
    <main>
      <div ref={trackerRef} hidden={view !== 'tracker'}>
        <Tracker
          key={`${openId ?? 'latest'}-${trackerVersion}`}
          repository={repository}
          documentRepository={documentRepository}
          pdfEngine={pdfEngine}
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
          onNew={() => {
            setSuggestedName('')
            setView('new')
          }}
          onClose={() => setView('tracker')}
          onRavelry={ravelrySource ? () => setView('ravelry') : undefined}
          onDropbox={dropboxClient ? () => setView('dropbox') : undefined}
        />
      )}
      {view === 'new' && (
        <NewProjectScreen
          key={suggestedName}
          initialName={suggestedName}
          onCreate={createProject}
          onClose={() => setView('projects')}
        />
      )}
      {view === 'ravelry' && ravelrySource && (
        <RavelryScreen
          source={ravelrySource}
          onUsePattern={(name) => {
            setSuggestedName(name)
            setView('new')
          }}
          onClose={() => setView('projects')}
        />
      )}
      {view === 'dropbox' && dropboxClient && dropboxReturn === 'working' && <p role="status">Connexion à Dropbox…</p>}
      {view === 'dropbox' && dropboxClient && dropboxReturn !== 'working' && (
        <DropboxScreen
          auth={dropboxClient.auth}
          provider={dropboxClient.provider}
          repository={repository}
          documentRepository={documentRepository}
          currentProjectId={currentId}
          notice={dropboxReturn === 'connected' ? DROPBOX_CONNECTED : dropboxReturn === 'failed' ? DROPBOX_FAILED : null}
          onAddPdf={addDropboxPdf}
          onRestored={handleRestored}
          onClose={() => setView('projects')}
        />
      )}
      <PwaStatus {...serviceWorker} />
    </main>
  )
}
