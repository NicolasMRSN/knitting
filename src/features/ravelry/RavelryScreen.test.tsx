import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  PatternSourceError,
  type PatternDetails,
  type PatternPage,
  type PatternSource,
  type PatternSourceFailure,
  type PatternSummary,
} from '../../domain/patternsource'
import { RavelryScreen } from './RavelryScreen'

const summary = (id: number, name: string, extra: Partial<PatternSummary> = {}): PatternSummary => ({
  id,
  name,
  designer: 'Woolfolk',
  photoUrl: null,
  free: false,
  url: `https://www.ravelry.com/patterns/library/${id}`,
  ...extra,
})

const page = (patterns: readonly PatternSummary[], extra: Partial<PatternPage> = {}): PatternPage => ({
  patterns,
  page: 1,
  pageCount: 25,
  total: 1248,
  ...extra,
})

const details = (extra: Partial<PatternDetails> = {}): PatternDetails => ({
  ...summary(1, 'Skratstillet Pullover'),
  craft: 'Knitting',
  yarnWeight: 'Fingering',
  difficulty: 4.04,
  gauge: '26 m. × 34 rgs = 10 cm',
  needles: ['2,5 mm', '3 mm'],
  ...extra,
})

function fakeSource(overrides: Partial<PatternSource> = {}) {
  const search = vi.fn<PatternSource['search']>(async () => page([summary(1, 'Skratstillet Pullover'), summary(2, 'Fair Isle Yoke', { free: true, designer: null })]))
  const get = vi.fn<PatternSource['get']>(async () => details())
  const source: PatternSource = { search, get, ...overrides }
  return { source, search, get }
}

function setup(sourceOverrides: Partial<PatternSource> = {}) {
  const fake = fakeSource(sourceOverrides)
  const onUsePattern = vi.fn()
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(<RavelryScreen source={fake.source} onUsePattern={onUsePattern} onClose={onClose} />)
  return { ...fake, onUsePattern, onClose, user }
}

async function search(user: ReturnType<typeof userEvent.setup>, query = 'pull jacquard') {
  await user.type(screen.getByRole('searchbox', { name: 'Rechercher un patron' }), query)
  await user.click(screen.getByRole('button', { name: 'Rechercher' }))
}

describe('RavelryScreen — recherche', () => {
  it('donne le focus au titre à l’ouverture et ne cherche pas tant que le champ est vide', async () => {
    const { user, search: searchSpy } = setup()
    expect(screen.getByRole('heading', { name: 'Ravelry' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un patron' }), '   ')
    expect(screen.getByRole('button', { name: 'Rechercher' })).toBeDisabled()
    expect(searchSpy).not.toHaveBeenCalled()
  })

  it('cherche avec le texte saisi, sans espaces autour, et montre les patrons', async () => {
    const { user, search: searchSpy } = setup()
    await search(user, '  pull jacquard ')
    expect(searchSpy).toHaveBeenCalledWith({ query: 'pull jacquard', page: 1, pageSize: 20 })
    expect(await screen.findByRole('button', { name: /Skratstillet Pullover/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('1 248 patrons · page 1 sur 25')
  })

  it('écrit « gratuit » ou « payant » en toutes lettres et le nom du créateur quand il y en a un', async () => {
    const { user } = setup()
    await search(user)
    const paid = await screen.findByRole('button', { name: /Skratstillet Pullover/ })
    expect(within(paid).getByText('payant')).toBeInTheDocument()
    expect(within(paid).getByText('Woolfolk')).toBeInTheDocument()
    const free = screen.getByRole('button', { name: /Fair Isle Yoke/ })
    expect(within(free).getByText('gratuit')).toBeInTheDocument()
  })

  it('montre la photo quand il y en a une, sans lui donner de texte alternatif (le nom est déjà écrit)', async () => {
    const { user } = setup({ search: async () => page([summary(1, 'Châle', { photoUrl: 'https://img.example/a.jpg' })]) })
    await search(user)
    const hit = await screen.findByRole('button', { name: /Châle/ })
    const photo = hit.querySelector('img')
    expect(photo).toHaveAttribute('src', 'https://img.example/a.jpg')
    expect(photo).toHaveAttribute('alt', '')
  })

  it('dit quand rien n’a été trouvé', async () => {
    const { user } = setup({ search: async () => page([], { total: 0, pageCount: 1 }) })
    await search(user, 'zzz')
    expect(await screen.findByText(/Aucun patron trouvé pour « zzz »/)).toBeInTheDocument()
  })

  it('pagine : suivant et précédent relancent la recherche sur la bonne page, aux extrémités le bouton est grisé', async () => {
    const searchSpy = vi.fn<PatternSource['search']>(async ({ page: wanted = 1 }) => page([summary(wanted, `Patron page ${wanted}`)], { page: wanted, pageCount: 3, total: 50 }))
    const { user } = setup({ search: searchSpy })
    await search(user)
    await screen.findByRole('button', { name: /Patron page 1/ })
    expect(screen.getByRole('button', { name: 'Page précédente' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Page suivante' }))
    await screen.findByRole('button', { name: /Patron page 2/ })
    expect(searchSpy).toHaveBeenLastCalledWith({ query: 'pull jacquard', page: 2, pageSize: 20 })
    await user.click(screen.getByRole('button', { name: 'Page suivante' }))
    await screen.findByRole('button', { name: /Patron page 3/ })
    expect(screen.getByRole('button', { name: 'Page suivante' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Page précédente' }))
    await screen.findByRole('button', { name: /Patron page 2/ })
  })

  it('ne garde que la dernière recherche quand une réponse plus ancienne arrive après', async () => {
    let releaseFirst: (value: PatternPage) => void = () => undefined
    const searchSpy = vi
      .fn<PatternSource['search']>()
      .mockImplementationOnce(() => new Promise((resolve) => (releaseFirst = resolve)))
      .mockResolvedValueOnce(page([summary(2, 'Réponse récente')]))
    const { user } = setup({ search: searchSpy })
    await search(user, 'ancienne')
    await user.clear(screen.getByRole('searchbox', { name: 'Rechercher un patron' }))
    await search(user, 'récente')
    await screen.findByRole('button', { name: /Réponse récente/ })
    releaseFirst(page([summary(1, 'Réponse ancienne')]))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Réponse ancienne/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Réponse récente/ })).toBeInTheDocument()
  })

  it('ferme l’écran', async () => {
    const { user, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('RavelryScreen — erreurs', () => {
  it.each<[PatternSourceFailure, RegExp]>([
    ['offline', /Pas de connexion/],
    ['rate-limited', /Trop de recherches/],
    ['unavailable', /Ravelry ne répond pas/],
    ['invalid-response', /Ravelry ne répond pas/],
  ])('affiche le bon message pour %s', async (failure, message) => {
    const { user } = setup({
      search: async () => {
        throw new PatternSourceError(failure)
      },
    })
    await search(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('traite une erreur inattendue comme un Ravelry qui ne répond pas', async () => {
    const { user } = setup({
      search: async () => {
        throw new Error('boum')
      },
    })
    await search(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Ravelry ne répond pas/)
  })

  it('propose « Réessayer » hors ligne, qui refait la même recherche', async () => {
    const searchSpy = vi
      .fn<PatternSource['search']>()
      .mockRejectedValueOnce(new PatternSourceError('offline'))
      .mockResolvedValueOnce(page([summary(1, 'Châle')]))
    const { user } = setup({ search: searchSpy })
    await search(user)
    await user.click(await screen.findByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('button', { name: /Châle/ })).toBeInTheDocument()
    expect(searchSpy).toHaveBeenCalledTimes(2)
    expect(searchSpy).toHaveBeenLastCalledWith({ query: 'pull jacquard', page: 1, pageSize: 20 })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('efface l’erreur à la recherche suivante', async () => {
    const searchSpy = vi
      .fn<PatternSource['search']>()
      .mockRejectedValueOnce(new PatternSourceError('rate-limited'))
      .mockResolvedValueOnce(page([summary(1, 'Châle')]))
    const { user } = setup({ search: searchSpy })
    await search(user)
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Rechercher' }))
    await screen.findByRole('button', { name: /Châle/ })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('RavelryScreen — fiche', () => {
  async function openFirst(user: ReturnType<typeof userEvent.setup>) {
    await search(user)
    await user.click(await screen.findByRole('button', { name: /Skratstillet Pullover/ }))
  }

  it('charge la fiche du patron choisi et en montre les faits', async () => {
    const { user, get } = setup()
    await openFirst(user)
    expect(get).toHaveBeenCalledWith(1)
    expect(await screen.findByRole('heading', { name: 'Skratstillet Pullover' })).toBeInTheDocument()
    expect(screen.getByText('par Woolfolk')).toBeInTheDocument()
    expect(screen.getByText('Tricot')).toBeInTheDocument()
    expect(screen.getByText('Fingering')).toBeInTheDocument()
    expect(screen.getByText('4 sur 5')).toBeInTheDocument()
    expect(screen.getByText('26 m. × 34 rgs = 10 cm')).toBeInTheDocument()
    expect(screen.getByText('2,5 mm · 3 mm')).toBeInTheDocument()
    expect(screen.getByText('payant')).toBeInTheDocument()
  })

  it('traduit la technique et omet ce que Ravelry ne dit pas', async () => {
    const { user } = setup({ get: async () => details({ craft: 'Crochet', yarnWeight: null, difficulty: null, gauge: null, needles: [], designer: null }) })
    await openFirst(user)
    expect(await screen.findByText('Crochet')).toBeInTheDocument()
    expect(screen.queryByText('Laine')).not.toBeInTheDocument()
    expect(screen.queryByText('Difficulté')).not.toBeInTheDocument()
    expect(screen.queryByText('Échantillon')).not.toBeInTheDocument()
    expect(screen.queryByText('Aiguilles')).not.toBeInTheDocument()
    expect(screen.queryByText(/^par /)).not.toBeInTheDocument()
  })

  it('crée un projet avec le nom du patron', async () => {
    const { user, onUsePattern } = setup()
    await openFirst(user)
    await user.click(await screen.findByRole('button', { name: 'Créer un projet avec ce nom' }))
    expect(onUsePattern).toHaveBeenCalledWith('Skratstillet Pullover')
  })

  it('renvoie vers Ravelry dans un nouvel onglet, sans donner la main à la page ouverte', async () => {
    const { user } = setup()
    await openFirst(user)
    const link = await screen.findByRole('link', { name: /Ouvrir sur Ravelry/ })
    expect(link).toHaveAttribute('href', 'https://www.ravelry.com/patterns/library/1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(/ne le récupère pas/)).toBeInTheDocument()
  })

  it('revient aux résultats sans refaire la recherche, le focus sur le patron regardé', async () => {
    const { user, search: searchSpy } = setup()
    await openFirst(user)
    await screen.findByRole('heading', { name: 'Skratstillet Pullover' })
    await user.click(screen.getByRole('button', { name: 'Résultats' }))
    expect(searchSpy).toHaveBeenCalledTimes(1)
    const hit = await screen.findByRole('button', { name: /Skratstillet Pullover/ })
    expect(hit).toHaveFocus()
  })

  it('dit quand la fiche n’existe plus, et laisse revenir', async () => {
    const { user } = setup({
      get: async () => {
        throw new PatternSourceError('not-found')
      },
    })
    await openFirst(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/n’existe plus sur Ravelry/)
    await user.click(screen.getByRole('button', { name: 'Résultats' }))
    expect(await screen.findByRole('button', { name: /Skratstillet Pullover/ })).toBeInTheDocument()
  })

  it('dit que la fiche charge, puis affiche l’erreur de connexion avec « Réessayer »', async () => {
    const getSpy = vi
      .fn<PatternSource['get']>()
      .mockRejectedValueOnce(new PatternSourceError('offline'))
      .mockResolvedValueOnce(details())
    const { user } = setup({ get: getSpy })
    await openFirst(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Pas de connexion/)
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('heading', { name: 'Skratstillet Pullover' })).toBeInTheDocument()
    expect(getSpy).toHaveBeenCalledTimes(2)
  })

  it('ignore une fiche qui arrive après qu’on est revenu aux résultats', async () => {
    let release: (value: PatternDetails) => void = () => undefined
    const { user } = setup({ get: () => new Promise((resolve) => (release = resolve)) })
    await openFirst(user)
    expect(screen.getByRole('status', { name: /Chargement/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Résultats' }))
    release(details())
    await screen.findByRole('button', { name: /Skratstillet Pullover/ })
    expect(screen.queryByRole('heading', { name: 'Skratstillet Pullover' })).not.toBeInTheDocument()
  })
})
