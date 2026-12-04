import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  PatternSourceError,
  type PatternDetails,
  type PatternPage,
  type PatternSource,
  type PatternSourceFailure,
  type PatternSummary,
} from '../../domain/patternsource'

const PAGE_SIZE = 20

const MESSAGES: Record<PatternSourceFailure, { readonly title: string; readonly detail: string }> = {
  offline: { title: 'Pas de connexion.', detail: 'La recherche a besoin d’Internet. Vos projets et vos PDF restent utilisables.' },
  'rate-limited': { title: 'Trop de recherches.', detail: 'Ravelry limite le nombre de requêtes : réessayez dans une minute.' },
  unavailable: { title: 'Ravelry ne répond pas.', detail: 'Ce n’est pas lié à votre appareil. Réessayez plus tard.' },
  'invalid-response': { title: 'Ravelry ne répond pas.', detail: 'Ce n’est pas lié à votre appareil. Réessayez plus tard.' },
  'not-found': { title: 'Ce patron n’existe plus sur Ravelry.', detail: 'Il a peut-être été retiré par son créateur.' },
}

const CRAFTS: Record<string, string> = {
  Knitting: 'Tricot',
  Crochet: 'Crochet',
  'Machine Knitting': 'Tricot machine',
  'Loom Knitting': 'Tricot sur métier',
}

/** Ce qu'on n'a pas su faire : une erreur d'une autre nature qu'une panne de la source est traitée comme une panne. */
const failureOf = (error: unknown): PatternSourceFailure => (error instanceof PatternSourceError ? error.failure : 'unavailable')

const plural = (count: number, one: string, many: string) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`

interface RavelryScreenProps {
  readonly source: PatternSource
  /** « Créer un projet avec ce nom » : l'écran de création s'ouvre avec le nom du patron. */
  readonly onUsePattern: (name: string) => void
  readonly onClose: () => void
}

type Detail =
  | { readonly id: number; readonly state: 'loading' }
  | { readonly id: number; readonly state: 'error'; readonly failure: PatternSourceFailure }
  | { readonly id: number; readonly state: 'ready'; readonly details: PatternDetails }

function Photo({ url, large = false }: { readonly url: string | null; readonly large?: boolean }) {
  const className = large ? 'photo big' : 'photo'
  if (!url) return <span className={className} aria-hidden="true">🧶</span>
  // Le nom du patron est déjà écrit à côté : l'image est décorative.
  return <img className={className} src={url} alt="" loading="lazy" />
}

function ErrorBanner({ failure, onRetry }: { readonly failure: PatternSourceFailure; readonly onRetry?: () => void }) {
  const message = MESSAGES[failure]
  return (
    <div role="alert" className={`banner ${failure === 'rate-limited' ? 'warn' : 'err'}`}>
      <b>{message.title}</b> {message.detail}
      {onRetry && failure !== 'not-found' && (
        <>
          <br />
          <button type="button" onClick={onRetry}>
            Réessayer
          </button>
        </>
      )}
    </div>
  )
}

function Facts({ details }: { readonly details: PatternDetails }) {
  const rows: Array<readonly [string, string]> = []
  if (details.craft) rows.push(['Technique', CRAFTS[details.craft] ?? details.craft])
  if (details.yarnWeight) rows.push(['Laine', details.yarnWeight])
  if (details.difficulty !== null) rows.push(['Difficulté', `${details.difficulty.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sur 5`])
  if (details.gauge) rows.push(['Échantillon', details.gauge])
  if (details.needles.length > 0) rows.push(['Aiguilles', details.needles.join(' · ')])
  if (rows.length === 0) return null
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label} className="fact">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PatternRow({ pattern, onOpen }: { readonly pattern: PatternSummary; readonly onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="hit" data-pattern-id={pattern.id} onClick={onOpen}>
        <Photo url={pattern.photoUrl} />
        <span className="hit-text">
          <b>{pattern.name}</b>
          {pattern.designer && <small>{pattern.designer}</small>}
        </span>
        <span className={`tag${pattern.free ? '' : ' paid'}`}>{pattern.free ? 'gratuit' : 'payant'}</span>
      </button>
    </li>
  )
}

/**
 * Trouver un patron sur Ravelry (ADR-0004) : chercher, regarder la fiche, créer un projet qui en
 * porte le nom. Le PDF, lui, se télécharge sur Ravelry : on ne le récupère pas. Hors ligne ou
 * en panne, un message le dit ; rien de ce qui sert à tricoter n'en dépend.
 */
export function RavelryScreen({ source, onUsePattern, onClose }: RavelryScreenProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ readonly query: string; readonly page: PatternPage } | null>(null)
  const [searching, setSearching] = useState(false)
  const [failure, setFailure] = useState<PatternSourceFailure | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const lastSearch = useRef<{ readonly query: string; readonly page: number } | null>(null)
  // Seule la dernière demande compte : une réponse plus lente qui arrive après est jetée.
  const searchRequest = useRef(0)
  const detailRequest = useRef(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const returnTo = useRef<number | null>(null)

  // Le bouton qui a ouvert cet écran a disparu : le focus passe au titre, qui est annoncé.
  useEffect(() => headingRef.current?.focus(), [])

  // Au retour de la fiche, le focus retrouve le patron qu'on regardait.
  useEffect(() => {
    if (detail !== null || returnTo.current === null) return
    listRef.current?.querySelector<HTMLElement>(`[data-pattern-id="${returnTo.current}"]`)?.focus()
    returnTo.current = null
  }, [detail])

  async function runSearch(text: string, page: number) {
    const id = ++searchRequest.current
    lastSearch.current = { query: text, page }
    setSearching(true)
    setFailure(null)
    try {
      const found = await source.search({ query: text, page, pageSize: PAGE_SIZE })
      if (id !== searchRequest.current) return
      setResults({ query: text, page: found })
    } catch (error) {
      if (id !== searchRequest.current) return
      setFailure(failureOf(error))
    }
    setSearching(false)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = query.trim()
    if (text) void runSearch(text, 1)
  }

  const retrySearch = () => {
    if (lastSearch.current) void runSearch(lastSearch.current.query, lastSearch.current.page)
  }

  async function openDetail(id: number) {
    const request = ++detailRequest.current
    returnTo.current = id
    setDetail({ id, state: 'loading' })
    try {
      const details = await source.get(id)
      if (request === detailRequest.current) setDetail({ id, state: 'ready', details })
    } catch (error) {
      if (request === detailRequest.current) setDetail({ id, state: 'error', failure: failureOf(error) })
    }
  }

  const backToResults = () => {
    detailRequest.current += 1
    setDetail(null)
  }

  const header = (
    <header className="screen-head">
      <h1 ref={headingRef} tabIndex={-1}>
        Ravelry
      </h1>
      <button type="button" className="mode-button" aria-label="Fermer" onClick={onClose}>
        ✕
      </button>
    </header>
  )

  if (detail) {
    return (
      <section className="projects" aria-label="Fiche du patron">
        {header}
        <button type="button" className="back-button" aria-label="Résultats" onClick={backToResults}>
          ‹ Résultats
        </button>
        {detail.state === 'loading' && (
          <p role="status" aria-label="Chargement de la fiche">
            Chargement de la fiche…
          </p>
        )}
        {detail.state === 'error' && <ErrorBanner failure={detail.failure} onRetry={() => void openDetail(detail.id)} />}
        {detail.state === 'ready' && (
          <>
            <Photo url={detail.details.photoUrl} large />
            <h2>{detail.details.name}</h2>
            <div className="detail-by">
              {detail.details.designer && <small>par {detail.details.designer}</small>}
              <span className={`tag${detail.details.free ? '' : ' paid'}`}>{detail.details.free ? 'gratuit' : 'payant'}</span>
            </div>
            <Facts details={detail.details} />
            <button type="button" className="primary-button" onClick={() => onUsePattern(detail.details.name)}>
              Créer un projet avec ce nom
            </button>
            <a className="link-button" href={detail.details.url} target="_blank" rel="noopener noreferrer">
              Ouvrir sur Ravelry ↗
            </a>
            <p className="screen-note">
              Le patron lui-même (le PDF) se télécharge sur Ravelry : l’application ne le récupère pas. Le nouveau projet reçoit le
              nom du patron ; vous y ajoutez ensuite votre PDF. Source : Ravelry.
            </p>
          </>
        )}
      </section>
    )
  }

  const pageCount = results?.page.pageCount ?? 1
  const current = results?.page.page ?? 1
  return (
    <section className="projects" aria-label="Recherche Ravelry">
      {header}
      <form className="searchbar" role="search" onSubmit={submit}>
        <input
          type="search"
          aria-label="Rechercher un patron"
          placeholder="Pull jacquard, châle…"
          value={query}
          maxLength={200}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className="primary-button" aria-label="Rechercher" disabled={query.trim() === ''}>
          <span aria-hidden="true">🔎</span>
        </button>
      </form>
      {failure && <ErrorBanner failure={failure} onRetry={retrySearch} />}
      <p role="status">
        {searching ? 'Recherche en cours…' : results && results.page.patterns.length > 0 ? `${plural(results.page.total, 'patron', 'patrons')} · page ${current} sur ${pageCount}` : ''}
      </p>
      {results && results.page.patterns.length === 0 && !searching && (
        <div className="banner info">Aucun patron trouvé pour « {results.query} ». Essayez moins de mots.</div>
      )}
      <div ref={listRef}>
        <ul className="project-list">
          {results?.page.patterns.map((pattern) => (
            <PatternRow key={pattern.id} pattern={pattern} onOpen={() => void openDetail(pattern.id)} />
          ))}
        </ul>
      </div>
      {results && pageCount > 1 && (
        <div className="pager">
          <button type="button" aria-label="Page précédente" disabled={current <= 1 || searching} onClick={() => void runSearch(results.query, current - 1)}>
            ‹ Précédent
          </button>
          <small aria-hidden="true">
            {current} / {pageCount}
          </small>
          <button type="button" aria-label="Page suivante" disabled={current >= pageCount || searching} onClick={() => void runSearch(results.query, current + 1)}>
            Suivant ›
          </button>
        </div>
      )}
    </section>
  )
}
