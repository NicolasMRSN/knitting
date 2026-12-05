import { describe, expect, it } from 'vitest'
import { readConfig } from './config'

describe('readConfig', () => {
  it('ne propose ni Ravelry ni Dropbox quand rien n’est défini', () => {
    expect(readConfig({})).toEqual({ ravelryProxyUrl: null, dropboxAppKey: null })
  })

  it.each([
    ['https://proxy.example', 'https://proxy.example'],
    ['https://proxy.example///', 'https://proxy.example'],
    ['  https://proxy.example/api ', 'https://proxy.example/api'],
    ['http://localhost:8787', 'http://localhost:8787'],
    ['/', ''],
    ['/proxy/', '/proxy'],
  ])('lit l’adresse du proxy %j', (value, expected) => {
    expect(readConfig({ VITE_RAVELRY_PROXY_URL: value }).ravelryProxyUrl).toBe(expected)
  })

  it.each(['', '   ', 'proxy.example', 'http://proxy.example', 'javascript:alert(1)', '//autre.example', 'ftp://x'])(
    'refuse l’adresse du proxy %j (https obligatoire hors poste local)',
    (value) => {
      expect(readConfig({ VITE_RAVELRY_PROXY_URL: value }).ravelryProxyUrl).toBeNull()
    },
  )

  it('lit la clé de l’application Dropbox, sans espaces', () => {
    expect(readConfig({ VITE_DROPBOX_APP_KEY: '  abc123  ' }).dropboxAppKey).toBe('abc123')
  })

  it.each(['', '   ', 'a b', 'clé;'])('refuse la clé Dropbox %j', (value) => {
    expect(readConfig({ VITE_DROPBOX_APP_KEY: value }).dropboxAppKey).toBeNull()
  })
})
