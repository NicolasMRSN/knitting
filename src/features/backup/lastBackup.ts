const KEY = 'knitting.lastBackup'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/**
 * Quand la dernière sauvegarde a été faite sur cet appareil (export ou Dropbox), en millisecondes ;
 * `null` si jamais. Une simple date dans le navigateur : elle n'entre pas dans la sauvegarde elle-même.
 */
export function readLastBackup(storage: ReadableStorage = localStorage): number | null {
  try {
    const value = storage.getItem(KEY)
    if (value === null || !/^\d{1,16}$/.test(value)) return null
    return Number(value)
  } catch {
    return null
  }
}

/** Un stockage qui refuse (mode privé, quota) ne doit jamais faire échouer une sauvegarde réussie. */
export function recordBackup(at: number, storage: WritableStorage = localStorage): void {
  try {
    storage.setItem(KEY, String(Math.floor(at)))
  } catch {
    // Le rappel sera simplement un peu trop pressé.
  }
}
