import { z } from 'zod'
import { checkRemoteName, SyncError, type RemoteFile, type SyncProvider } from '../../domain/sync'

const API = 'https://api.dropboxapi.com/2'
const CONTENT = 'https://content.dropboxapi.com/2'
/** Un dossier d'application ne dépasse pas quelques dizaines de fichiers : on s'arrête bien avant l'infini. */
const MAX_PAGES = 10

const entrySchema = z.object({ '.tag': z.string(), name: z.string(), size: z.number().optional(), server_modified: z.string().optional() })
const listSchema = z.object({ entries: z.array(entrySchema), has_more: z.boolean().optional(), cursor: z.string().optional() })

/** Les en-têtes ne portent que de l'ASCII : tout le reste passe en \uXXXX (consigne de Dropbox). */
const asciiJson = (value: unknown): string =>
  JSON.stringify(value).replace(/[\u007f-\uffff]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)

export interface DropboxProviderOptions {
  /** Un jeton d'accès valide (renouvelé au besoin) ; rejette quand il faut se reconnecter. */
  readonly token: () => Promise<string>
  readonly fetch?: (input: string, init?: RequestInit) => Promise<Response>
}

/**
 * Le dossier de l'application chez Dropbox, vu comme un `SyncProvider`. Pas d'accès au reste du
 * Dropbox : l'application est limitée à son dossier (type « App folder »), les chemins n'ont qu'un niveau.
 */
export function createDropboxProvider({ token, fetch: send = (input, init) => fetch(input, init) }: DropboxProviderOptions): SyncProvider {
  async function call(url: string, init: RequestInit): Promise<Response> {
    const bearer = await token()
    let response: Response
    try {
      response = await send(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${bearer}` } })
    } catch {
      throw new SyncError('offline')
    }
    if (response.ok) return response
    if (response.status === 401 || response.status === 403) throw new SyncError('unauthorized')
    if (response.status === 429) throw new SyncError('rate-limited')
    throw new SyncError(response.status === 409 && (await isNotFound(response)) ? 'not-found' : 'unavailable')
  }

  const rpc = (path: string, body: unknown) =>
    call(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  return {
    async list(): Promise<readonly RemoteFile[]> {
      const files: RemoteFile[] = []
      let response: Response
      try {
        response = await rpc('/files/list_folder', { path: '', limit: 200 })
      } catch (error) {
        // Le dossier n'existe pas encore chez Dropbox : rien n'a été déposé.
        if (error instanceof SyncError && error.failure === 'not-found') return []
        throw error
      }
      for (let page = 0; page < MAX_PAGES; page++) {
        const parsed = listSchema.safeParse(await response.json().catch(() => null))
        if (!parsed.success) throw new SyncError('unavailable')
        for (const entry of parsed.data.entries) {
          if (entry['.tag'] !== 'file') continue
          files.push({ name: entry.name, size: entry.size ?? 0, modifiedAt: entry.server_modified ? Date.parse(entry.server_modified) : 0 })
        }
        if (!parsed.data.has_more || !parsed.data.cursor) break
        response = await rpc('/files/list_folder/continue', { cursor: parsed.data.cursor })
      }
      return files
    },

    async upload(name, content) {
      const path = `/${checkRemoteName(name)}`
      await call(`${CONTENT}/files/upload`, {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'dropbox-api-arg': asciiJson({ path, mode: 'overwrite', autorename: false, mute: true }),
        },
        body: content,
      })
    },

    async download(name) {
      const path = `/${checkRemoteName(name)}`
      const response = await call(`${CONTENT}/files/download`, { method: 'POST', headers: { 'dropbox-api-arg': asciiJson({ path }) } })
      return response.arrayBuffer()
    },
  }
}

async function isNotFound(response: Response): Promise<boolean> {
  const body = (await response.json().catch(() => null)) as { error_summary?: unknown } | null
  return typeof body?.error_summary === 'string' && body.error_summary.includes('not_found')
}
