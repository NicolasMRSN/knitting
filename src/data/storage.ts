/**
 * Demande au navigateur de ne pas purger le stockage de l'application (Safari/iOS peut vider
 * IndexedDB après quelques jours sans visite). Sans effet là où l'API n'existe pas.
 */
export async function requestPersistentStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.storage,
): Promise<boolean> {
  if (!storage?.persist) return false
  try {
    return (await storage.persisted?.()) === true || (await storage.persist())
  } catch {
    return false
  }
}
