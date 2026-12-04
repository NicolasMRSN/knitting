import { createRavelryHandler, type RavelryEnv } from './ravelry'

/**
 * Point d'entrée Cloudflare Worker. `RAVELRY_USERNAME` et `RAVELRY_PASSWORD` sont des secrets du
 * Worker (`wrangler secret put`), jamais des variables du dépôt ni du bundle de la PWA.
 */
let handler: ReturnType<typeof createRavelryHandler> | undefined

export default {
  fetch(request: Request, env: RavelryEnv): Promise<Response> {
    handler ??= createRavelryHandler({ env })
    return handler(request)
  },
}
