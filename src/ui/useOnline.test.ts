import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useOnline } from './useOnline'

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

describe('useOnline', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reflète l’état du réseau au départ', () => {
    setOnline(false)
    expect(renderHook(() => useOnline()).result.current).toBe(false)
    setOnline(true)
    expect(renderHook(() => useOnline()).result.current).toBe(true)
  })

  it('suit le passage hors ligne puis le retour du réseau', () => {
    setOnline(true)
    const { result } = renderHook(() => useOnline())
    act(() => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)
    act(() => {
      setOnline(true)
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(true)
  })

  it('cesse d’écouter au démontage', () => {
    setOnline(true)
    const remove = vi.spyOn(window, 'removeEventListener')
    renderHook(() => useOnline()).unmount()
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function))
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function))
  })
})
