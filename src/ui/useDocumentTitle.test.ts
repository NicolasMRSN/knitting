import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { APP_NAME, useDocumentTitle } from './useDocumentTitle'

describe('useDocumentTitle', () => {
  afterEach(() => {
    document.title = ''
  })

  it('met le titre de l’écran devant le nom de l’application', () => {
    renderHook(() => useDocumentTitle('Mes projets'))
    expect(document.title).toBe(`Mes projets — ${APP_NAME}`)
  })

  it('suit le titre quand il change', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), { initialProps: { title: 'Pull' } })
    rerender({ title: 'Bonnet' })
    expect(document.title).toBe(`Bonnet — ${APP_NAME}`)
  })

  it('n’ajoute que le nom de l’application quand l’écran n’a pas de titre', () => {
    renderHook(() => useDocumentTitle(undefined))
    expect(document.title).toBe(APP_NAME)
    renderHook(() => useDocumentTitle('   '))
    expect(document.title).toBe(APP_NAME)
  })
})
