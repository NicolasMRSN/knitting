import { useEffect } from 'react'

export const APP_NAME = 'Knitting'

/** Le titre de l'onglet (et de l'historique) dit où l'on est : « écran — Knitting », ou le nom seul sans écran. */
export function useDocumentTitle(screen: string | undefined): void {
  const label = screen?.trim()
  useEffect(() => {
    document.title = label ? `${label} — ${APP_NAME}` : APP_NAME
  }, [label])
}
