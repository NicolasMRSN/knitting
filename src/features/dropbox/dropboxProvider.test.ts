// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { SyncError } from '../../domain/sync'
import { createDropboxProvider } from './dropboxProvider'

type Reply = Response | Promise<Response>

function setup(reply: (url: string, init: RequestInit) => Reply = () => new Response('{}')) {
  const calls: { url: string; init: RequestInit }[] = []
  const token = vi.fn(async () => 'jeton')
  const provider = createDropboxProvider({
    token,
    fetch: async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} })
      return reply(String(input), init ?? {})
    },
  })
  return { provider, calls, token }
}

const headers = (init: RequestInit) => new Headers(init.headers)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('Dropbox — liste', () => {
  it('liste les fichiers du dossier de l’application, sans les dossiers', async () => {
    const { provider, calls } = setup(() =>
      json({
        entries: [
          { '.tag': 'file', name: 'sauvegarde.json', size: 120, server_modified: '2026-12-04T10:00:00Z' },
          { '.tag': 'folder', name: 'archives' },
          { '.tag': 'file', name: 'patron.pdf', size: 4_000_000, server_modified: '2026-11-30T08:30:00Z' },
        ],
        has_more: false,
      }),
    )
    expect(await provider.list()).toEqual([
      { name: 'sauvegarde.json', size: 120, modifiedAt: Date.parse('2026-12-04T10:00:00Z') },
      { name: 'patron.pdf', size: 4_000_000, modifiedAt: Date.parse('2026-11-30T08:30:00Z') },
    ])
    expect(calls[0]?.url).toBe('https://api.dropboxapi.com/2/files/list_folder')
    expect(headers(calls[0]?.init ?? {}).get('authorization')).toBe('Bearer jeton')
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ path: '' })
  })

  it('suit les pages de résultats', async () => {
    const { provider, calls } = setup((url) =>
      url.endsWith('/list_folder')
        ? json({ entries: [{ '.tag': 'file', name: 'a.json', size: 1, server_modified: '2026-01-01T00:00:00Z' }], has_more: true, cursor: 'suite' })
        : json({ entries: [{ '.tag': 'file', name: 'b.json', size: 2, server_modified: '2026-01-02T00:00:00Z' }], has_more: false }),
    )
    expect((await provider.list()).map((file) => file.name)).toEqual(['a.json', 'b.json'])
    expect(calls[1]?.url).toBe('https://api.dropboxapi.com/2/files/list_folder/continue')
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ cursor: 'suite' })
  })

  it('s’arrête après un nombre raisonnable de pages', async () => {
    const { provider, calls } = setup(() => json({ entries: [], has_more: true, cursor: 'encore' }))
    await provider.list()
    expect(calls.length).toBeLessThanOrEqual(11)
  })

  it('un dossier encore vide chez Dropbox est une liste vide', async () => {
    const { provider } = setup(() => json({ error_summary: 'path/not_found/..' }, 409))
    expect(await provider.list()).toEqual([])
  })

  it('rejette une réponse inattendue', async () => {
    const { provider } = setup(() => json({ entries: 'oops' }))
    await expect(provider.list()).rejects.toMatchObject({ failure: 'unavailable' })
  })
})

describe('Dropbox — dépôt', () => {
  it('dépose un fichier en remplaçant l’ancien, avec un chemin sûr dans l’en-tête', async () => {
    const { provider, calls } = setup()
    await provider.upload('Pull à torsades.json', new Blob(['{"a":1}']))
    const call = calls[0]
    expect(call?.url).toBe('https://content.dropboxapi.com/2/files/upload')
    expect(headers(call?.init ?? {}).get('content-type')).toBe('application/octet-stream')
    const argument = headers(call?.init ?? {}).get('dropbox-api-arg') ?? ''
    // Dropbox veut de l'ASCII dans l'en-tête : les accents passent en \uXXXX.
    expect(argument).toMatch(/^[\x20-\x7e]*$/)
    expect(JSON.parse(argument)).toEqual({ path: '/Pull à torsades.json', mode: 'overwrite', autorename: false, mute: true })
    expect(call?.init.body).toBeInstanceOf(Blob)
  })

  it('refuse un nom qui sortirait du dossier, sans appeler Dropbox', async () => {
    const { provider, calls } = setup()
    await expect(provider.upload('../x.json', new Blob([]))).rejects.toMatchObject({ failure: 'invalid-name' })
    await expect(provider.download('a/b')).rejects.toMatchObject({ failure: 'invalid-name' })
    expect(calls).toHaveLength(0)
  })
})

describe('Dropbox — lecture', () => {
  it('lit un fichier', async () => {
    const { provider, calls } = setup(() => new Response(new Uint8Array([1, 2, 3])))
    const data = await provider.download('sauvegarde.json')
    expect([...new Uint8Array(data)]).toEqual([1, 2, 3])
    expect(calls[0]?.url).toBe('https://content.dropboxapi.com/2/files/download')
    expect(JSON.parse(headers(calls[0]?.init ?? {}).get('dropbox-api-arg') ?? '')).toEqual({ path: '/sauvegarde.json' })
  })

  it('« introuvable » quand le fichier n’existe pas', async () => {
    const { provider } = setup(() => json({ error_summary: 'path/not_found/.' }, 409))
    await expect(provider.download('absent.json')).rejects.toMatchObject({ failure: 'not-found' })
  })
})

describe('Dropbox — échecs', () => {
  it.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [429, 'rate-limited'],
    [500, 'unavailable'],
    [503, 'unavailable'],
    [409, 'unavailable'],
  ])('traduit le statut %s en « %s »', async (status, expected) => {
    const { provider } = setup(() => json({ error_summary: 'autre' }, status))
    await expect(provider.upload('a.json', new Blob([]))).rejects.toMatchObject({ failure: expected })
  })

  it('« hors ligne » quand le réseau échoue', async () => {
    const { provider } = setup(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(provider.list()).rejects.toMatchObject({ failure: 'offline' })
  })

  it('transmet l’échec du jeton (reconnexion nécessaire) sans appeler Dropbox', async () => {
    const calls: string[] = []
    const provider = createDropboxProvider({
      token: () => Promise.reject(new SyncError('unauthorized')),
      fetch: async (input) => (calls.push(String(input)), new Response('{}')),
    })
    await expect(provider.list()).rejects.toMatchObject({ failure: 'unauthorized' })
    expect(calls).toHaveLength(0)
  })
})
