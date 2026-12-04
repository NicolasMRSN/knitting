import '@testing-library/jest-dom/vitest'

// Les tests de `server/` tournent sous Node, sans DOM : rien à doubler.
if (typeof window !== 'undefined') {
  // jsdom n'a ni mise en page ni matchMedia : on fournit des doublures déterministes.
  // - prefers-reduced-motion: reduce → les transitions de vue sont immédiates dans les tests ;
  // - ResizeObserver annonce toujours un conteneur de téléphone 360 × 520.
  window.matchMedia ??= (query: string) =>
    ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList

  class FakeResizeObserver implements ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element): void {
      const contentRect = { width: 360, height: 520 } as DOMRectReadOnly
      this.callback([{ target, contentRect } as ResizeObserverEntry], this)
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver ??= FakeResizeObserver
}
