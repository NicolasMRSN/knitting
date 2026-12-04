import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Stroke } from '../../domain/documents'
import { InkLayer } from './InkLayer'

const PAGE = { width: 600, height: 800 }
const FULL = { x: 0, y: 0, w: 1, h: 1 }

const stroke = (id: string, over: Partial<Stroke> = {}): Stroke => ({
  id,
  documentId: 'd1',
  page: 2,
  kind: 'pen',
  size: 'medium',
  color: '#d3334f',
  points: [
    { x: 0.1, y: 0.1 },
    { x: 0.5, y: 0.5 },
  ],
  createdAt: 1,
  ...over,
})

const paths = (container: HTMLElement) => [...container.querySelectorAll('path')]

describe('<InkLayer />', () => {
  it('trace les traits de la page demandée, et d’elle seule', () => {
    const { container } = render(
      <InkLayer strokes={[stroke('a'), stroke('b', { page: 3 })]} page={2} pageSize={PAGE} region={FULL} />,
    )
    expect(paths(container)).toHaveLength(1)
    expect(paths(container)[0]).toHaveAttribute('d', 'M60 80 L300 400')
  })

  it('donne au trait sa couleur et son épaisseur, en points de la page', () => {
    const { container } = render(<InkLayer strokes={[stroke('a')]} page={2} pageSize={PAGE} region={FULL} />)
    const path = paths(container)[0]
    expect(path).toHaveAttribute('stroke', '#d3334f')
    expect(path).toHaveAttribute('stroke-width', String(0.004 * 600))
    expect(path).toHaveAttribute('stroke-linecap', 'round')
    expect(path).toHaveAttribute('fill', 'none')
  })

  it('rend le surligneur translucide, large, et le stylo opaque', () => {
    const { container } = render(
      <InkLayer
        strokes={[stroke('stylo'), stroke('surligneur', { kind: 'highlighter', color: '#f2b705' })]}
        page={2}
        pageSize={PAGE}
        region={FULL}
      />,
    )
    const [pen, marker] = paths(container)
    expect(pen).not.toHaveAttribute('opacity')
    expect(Number(marker?.getAttribute('opacity'))).toBeLessThan(1)
    expect(Number(marker?.getAttribute('stroke-width'))).toBeGreaterThan(Number(pen?.getAttribute('stroke-width')))
  })

  it('garde l’ordre : le dernier trait tracé est dessiné par-dessus', () => {
    const { container } = render(
      <InkLayer
        strokes={[stroke('dessus', { createdAt: 2, color: '#2b6cb0' }), stroke('dessous', { createdAt: 1 })]}
        page={2}
        pageSize={PAGE}
        region={FULL}
      />,
    )
    expect(paths(container).map((p) => p.getAttribute('stroke'))).toEqual(['#d3334f', '#2b6cb0'])
  })

  it('montre la zone d’une capture : la fenêtre du SVG est la région, en points de la page', () => {
    const { container } = render(
      <InkLayer strokes={[stroke('a')]} page={2} pageSize={PAGE} region={{ x: 0.5, y: 0.25, w: 0.5, h: 0.5 }} />,
    )
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '300 200 300 400')
  })

  it('dessine aussi le trait en cours, par-dessus les autres', () => {
    const live = { kind: 'pen' as const, size: 'thick' as const, color: '#2f7d4f', points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.3 }] }
    const { container } = render(<InkLayer strokes={[stroke('a')]} page={2} pageSize={PAGE} region={FULL} live={live} />)
    expect(paths(container)).toHaveLength(2)
    expect(paths(container)[1]).toHaveAttribute('stroke', '#2f7d4f')
  })

  it('reste invisible aux lecteurs d’écran et ne capte aucun toucher', () => {
    const { container } = render(<InkLayer strokes={[stroke('a')]} page={2} pageSize={PAGE} region={FULL} />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveClass('notes-ink')
  })
})
