import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from './base64'

const bytes = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer
const read = (buffer: ArrayBuffer | undefined): number[] => [...new Uint8Array(buffer as ArrayBuffer)]

describe('toBase64', () => {
  it('encode comme le standard (avec bourrage)', () => {
    expect(toBase64(bytes())).toBe('')
    expect(toBase64(bytes(77))).toBe('TQ==')
    expect(toBase64(bytes(77, 97))).toBe('TWE=')
    expect(toBase64(bytes(77, 97, 110))).toBe('TWFu')
  })

  it('encode un gros tampon sans dépasser la pile (par morceaux)', () => {
    const big = new Uint8Array(300_000).map((_, index) => index % 251)
    expect(fromBase64(toBase64(big.buffer))).toBeDefined()
  })
})

describe('fromBase64', () => {
  it('relit exactement les octets encodés, quelle que soit la longueur', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 100, 99_999, 300_000]) {
      const original = new Uint8Array(length).map((_, index) => (index * 7) % 256)
      expect(read(fromBase64(toBase64(original.buffer)))).toEqual([...original])
    }
  })

  it('renvoie un tampon indépendant', () => {
    const decoded = fromBase64('TWFu') as ArrayBuffer
    expect(decoded).toBeInstanceOf(ArrayBuffer)
    expect(read(decoded)).toEqual([77, 97, 110])
  })

  it.each([
    ['des caractères hors alphabet', 'TW!u'],
    ['une longueur qui n’est pas multiple de 4', 'TWF'],
    ['du bourrage au milieu', 'TQ==TQ=='],
    ['trop de bourrage', 'T==='],
    ['des espaces', 'TW Fu'],
    ['un alphabet URL (- et _)', 'TW-_'],
  ])('refuse %s', (_label, text) => {
    expect(fromBase64(text)).toBeUndefined()
  })
})
