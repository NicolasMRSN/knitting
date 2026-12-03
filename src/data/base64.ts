/** Taille d'un morceau passé à `String.fromCharCode` : au-delà, l'appel peut dépasser la pile. */
const CHUNK = 0x8000

/** Alphabet standard, bourrage `=` uniquement en fin de texte (pas d'alphabet URL, pas d'espaces). */
const BASE64_SHAPE = /^[A-Za-z0-9+/]*={0,2}$/

/** Encode des octets en base64 standard, par morceaux (un PDF peut peser plusieurs Mo). */
export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let start = 0; start < bytes.length; start += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK))
  }
  return btoa(binary)
}

/** Décode du base64 standard ; `undefined` si le texte n'en est pas (jamais d'exception). */
export function fromBase64(text: string): ArrayBuffer | undefined {
  if (text.length % 4 !== 0 || !BASE64_SHAPE.test(text)) return undefined
  let binary: string
  try {
    binary = atob(text)
  } catch {
    return undefined
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}
