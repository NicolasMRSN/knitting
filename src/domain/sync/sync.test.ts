import { describe, expect, it } from 'vitest'
import { checkRemoteName, SyncError } from './index'

describe('checkRemoteName', () => {
  it.each(['sauvegarde.json', 'Pull à torsades (v2).json', 'a'.repeat(200)])('accepte %s', (name) => {
    expect(checkRemoteName(name)).toBe(name)
  })

  it.each(['', '.', '..', 'a/b.json', '../x', 'a\b', 'a\u0000b', 'a\nb', 'a'.repeat(201)])('refuse %j', (name) => {
    expect(() => checkRemoteName(name)).toThrow(SyncError)
    try {
      checkRemoteName(name)
    } catch (error) {
      expect(error).toMatchObject({ failure: 'invalid-name' })
    }
  })
})
