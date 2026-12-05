import { describe, expect, it, vi } from 'vitest'
import { PatternSourceError } from '../../domain/patternsource'
import { createRavelrySource } from './ravelryClient'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function setup(reply: () => Response | Promise<Response>) {
  const fetcher = vi.fn<(input: string) => Promise<Response>>(async () => reply())
  const source = createRavelrySource({ fetch: (input) => fetcher(String(input)), baseUrl: 'https://knitting.example' })
  return { fetcher, source }
}

const searchBody = {
  patterns: [
    {
      id: 7,
      name: 'Châle Aurore',
      permalink: 'chale-aurore',
      free: true,
      designer: { name: 'Jeanne' },
      first_photo: { small_url: 'https://images4-g.ravelrycache.com/a.jpg' },
      ignored: 'x',
    },
    { id: 8, name: 'Bonnet', permalink: 'bon net/../x', free: false, pattern_author: { name: 'Paul' }, first_photo: { small_url: 'http://insecure.example/b.jpg' } },
    { id: 9, name: 'Sans rien' },
  ],
  paginator: { page: 2, page_count: 5, results: 98 },
}

describe('source Ravelry — recherche', () => {
  it('appelle le proxy avec la recherche, et rend des fiches propres', async () => {
    const { fetcher, source } = setup(() => json(searchBody))
    const page = await source.search({ query: 'châle', page: 2, pageSize: 20, sort: 'popularity' })
    const url = new URL(fetcher.mock.calls[0]?.[0] ?? '')
    expect(url.origin + url.pathname).toBe('https://knitting.example/api/ravelry/patterns/search')
    expect(Object.fromEntries(url.searchParams)).toEqual({ query: 'châle', page: '2', page_size: '20', sort: 'popularity' })
    expect(page).toMatchObject({ page: 2, pageCount: 5, total: 98 })
    expect(page.patterns[0]).toEqual({
      id: 7,
      name: 'Châle Aurore',
      designer: 'Jeanne',
      photoUrl: 'https://images4-g.ravelrycache.com/a.jpg',
      free: true,
      url: 'https://www.ravelry.com/patterns/library/chale-aurore',
    })
  })

  it('ne garde que des liens sûrs : photo en https, lien Ravelry reconstruit', async () => {
    const { source } = setup(() => json(searchBody))
    const [, unsafe, bare] = (await source.search({ query: 'x' })).patterns
    expect(unsafe).toMatchObject({ designer: 'Paul', photoUrl: null, url: 'https://www.ravelry.com/patterns/library/8' })
    expect(bare).toEqual({ id: 9, name: 'Sans rien', designer: null, photoUrl: null, free: false, url: 'https://www.ravelry.com/patterns/library/9' })
  })

  it('n’envoie que ce qui est demandé', async () => {
    const { fetcher, source } = setup(() => json({ patterns: [], paginator: { page: 1, page_count: 0, results: 0 } }))
    await source.search({ query: '' })
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://knitting.example/api/ravelry/patterns/search')
  })

  it('une page sans paginateur compte une seule page', async () => {
    const { source } = setup(() => json({ patterns: [] }))
    expect(await source.search({ query: 'x' })).toEqual({ patterns: [], page: 1, pageCount: 1, total: 0 })
  })
})

describe('source Ravelry — fiche', () => {
  it('rend la fiche détaillée', async () => {
    const { fetcher, source } = setup(() =>
      json({
        pattern: {
          id: 7,
          name: 'Châle Aurore',
          permalink: 'chale-aurore',
          free: false,
          designer: { name: 'Jeanne' },
          craft: { name: 'Knitting' },
          yarn_weight: { name: 'DK' },
          difficulty_average: 3.4,
          gauge_description: '22 mailles = 10 cm',
          pattern_needle_sizes: [{ name: '4.0 mm' }, { name: 'US 6' }],
        },
      }),
    )
    const details = await source.get(7)
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://knitting.example/api/ravelry/patterns/7')
    expect(details).toMatchObject({
      id: 7,
      craft: 'Knitting',
      yarnWeight: 'DK',
      difficulty: 3.4,
      gauge: '22 mailles = 10 cm',
      needles: ['4.0 mm', 'US 6'],
      url: 'https://www.ravelry.com/patterns/library/chale-aurore',
    })
  })

  it('les champs absents restent vides', async () => {
    const { source } = setup(() => json({ pattern: { id: 7, name: 'Nu' } }))
    expect(await source.get(7)).toMatchObject({ craft: null, yarnWeight: null, difficulty: null, gauge: null, needles: [] })
  })

  it.each([[0], [-1], [1.5], [Number.NaN]])('refuse le numéro %s sans appeler le réseau', async (id) => {
    const { fetcher, source } = setup(() => json({}))
    await expect(source.get(id)).rejects.toMatchObject({ failure: 'not-found' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('source Ravelry — échecs', () => {
  const failure = async (reply: () => Response | Promise<Response>) => {
    const { source } = setup(reply)
    const error = await source.search({ query: 'x' }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(PatternSourceError)
    return (error as PatternSourceError).failure
  }

  it('hors ligne : le réseau lui-même échoue', async () => {
    expect(await failure(() => Promise.reject(new TypeError('Failed to fetch')))).toBe('offline')
  })

  it.each([
    [404, 'not-found'],
    [429, 'rate-limited'],
    [500, 'unavailable'],
    [502, 'unavailable'],
    [400, 'unavailable'],
  ])('traduit le statut %s en « %s »', async (status, expected) => {
    expect(await failure(() => json({ error: 'x' }, status))).toBe(expected)
  })

  it.each([
    ['du texte', () => new Response('<html>', { status: 200 })],
    ['une liste', () => json([])],
    ['des fiches sans nom', () => json({ patterns: [{ id: 1 }] })],
    ['un numéro décimal', () => json({ patterns: [{ id: 1.5, name: 'x' }] })],
  ])('rejette %s comme réponse invalide', async (_name, reply) => {
    expect(await failure(reply)).toBe('invalid-response')
  })
})
