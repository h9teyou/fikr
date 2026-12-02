import { describe, expect, it } from 'vitest'
import type { GraphElement, GraphExpression } from '../src/engine/types'
import {
  clampGraphView,
  dataToPoint,
  defaultGraphView,
  effectiveGraphView,
  formatTick,
  graphParams,
  graphPlotRect,
  niceStep,
  plotExpressions,
  pointToData,
  tickValues,
} from '../src/engine/graph/plot'

function expression(id: string, input: string, overrides: Partial<GraphExpression> = {}): GraphExpression {
  return { id, input, color: 'blue', dash: 'solid', visible: true, width: 2, ...overrides }
}

function graph(expressions: GraphExpression[]): GraphElement {
  return {
    id: 'graph-1',
    type: 'graph',
    x: 10,
    y: 20,
    w: 300,
    h: 200,
    expressions,
    view: defaultGraphView(),
    params: {},
  }
}

describe('plot layout', () => {
  it('computes the inner plot rect', () => {
    expect(graphPlotRect(graph([]))).toEqual({ x: 22, y: 62, w: 276, h: 146 })
  })

  it('clamps tiny graphs to a usable plot area', () => {
    const tiny = { ...graph([]), w: 20, h: 30 }
    expect(graphPlotRect(tiny)).toEqual({ x: 22, y: 62, w: 24, h: 24 })
  })

  it('keeps the graph aspect ratio correct', () => {
    const view = effectiveGraphView({ xMin: -10, xMax: 10, yMin: -1, yMax: 1 }, 100, 50)
    expect(view.xMin).toBe(-10)
    expect(view.xMax).toBe(10)
    expect(view.yMax - view.yMin).toBeCloseTo(10)
    expect((view.yMin + view.yMax) / 2).toBeCloseTo(0)
  })
})

describe('ticks', () => {
  it('chooses readable steps', () => {
    expect(niceStep(13, 100)).toBe(20)
    expect(niceStep(10, 100)).toBe(10)
    expect(niceStep(1, 100)).toBe(1)
    expect(niceStep(0, 100)).toBe(1)
  })

  it('generates tick values inside the range', () => {
    expect(tickValues(-1, 1, 0.5)).toEqual([-1, -0.5, 0, 0.5, 1])
    expect(tickValues(2, 1, 1)).toEqual([])
    expect(tickValues(0, 1, 0)).toEqual([])
  })

  it('formats multiples of pi', () => {
    expect(formatTick(0, Math.PI / 2, 'en')).toBe('0')
    expect(formatTick(Math.PI, Math.PI / 2, 'en')).toBe('π')
    expect(formatTick(Math.PI / 2, Math.PI / 2, 'en')).toBe('π/2')
    expect(formatTick((3 * Math.PI) / 2, Math.PI / 2, 'en')).toBe('3π/2')
    expect(formatTick(-Math.PI, Math.PI / 2, 'en')).toBe('−π')
  })

  it('formats decimals and negatives', () => {
    expect(formatTick(0.5, 0.5, 'en')).toBe('0.5')
    expect(formatTick(-2, 1, 'en')).toBe('−2')
  })
})

describe('sampling curves', () => {
  const view = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 }

  it('samples a visible expression across the plot width', () => {
    const curves = plotExpressions([expression('a', 'x')], view, 100, 100, {}, 5)
    expect(curves).toHaveLength(1)
    expect(curves[0].error).toBeUndefined()
    expect(curves[0].segments).toHaveLength(1)
    expect(curves[0].segments[0]).toHaveLength(21)
    expect(curves[0].segments[0][0]).toEqual({ x: 0, y: 100 })
    expect(curves[0].segments[0][20]).toEqual({ x: 100, y: 0 })
  })

  it('reports parse errors and skips hidden expressions', () => {
    const curves = plotExpressions(
      [expression('bad', 'sin('), expression('hidden', 'x^2', { visible: false })],
      view,
      100,
      100,
      {},
      10,
    )
    expect(curves).toHaveLength(1)
    expect(curves[0].error).toBeTruthy()
    expect(curves[0].segments).toEqual([])
  })

  it('splits curves at discontinuities', () => {
    const curves = plotExpressions([expression('a', '1/x')], view, 100, 100, {}, 2)
    expect(curves[0].segments.length).toBeGreaterThanOrEqual(2)
  })

  it('uses parameters from the params registry', () => {
    const curves = plotExpressions([expression('a', 'a x')], view, 100, 100, { a: 0 }, 10)
    expect(curves[0].segments).toHaveLength(1)
    expect(curves[0].segments[0].every((point) => point.y === 50)).toBe(true)
  })
})

describe('coordinate conversion', () => {
  const view = { xMin: -10, xMax: 10, yMin: -5, yMax: 5 }

  it('maps points to data and back', () => {
    expect(pointToData(50, 50, view, 100, 100)).toEqual({ x: 0, y: 0 })
    expect(pointToData(0, 0, view, 100, 100)).toEqual({ x: -10, y: 5 })
    expect(dataToPoint(-10, 5, view, 100, 100)).toEqual({ x: 0, y: 0 })
    const round = dataToPoint(3, -2, view, 100, 100)
    const back = pointToData(round.x, round.y, view, 100, 100)
    expect(back.x).toBeCloseTo(3)
    expect(back.y).toBeCloseTo(-2)
  })
})

describe('graph helpers', () => {
  it('collects unique parameters from expressions', () => {
    const params = graphParams(
      graph([expression('a', 'a x + b'), expression('b', 'sin(k x)')]),
    )
    expect(params).toEqual(['a', 'b', 'k'])
  })

  it('clamps degenerate views while preserving the center', () => {
    const clamped = clampGraphView({ xMin: 4, xMax: 4, yMin: 2, yMax: 2 })
    expect(clamped.xMax).toBeGreaterThan(clamped.xMin)
    expect(clamped.yMax).toBeGreaterThan(clamped.yMin)
    expect((clamped.xMin + clamped.xMax) / 2).toBeCloseTo(4)
    expect((clamped.yMin + clamped.yMax) / 2).toBeCloseTo(2)
  })

  it('ships a sensible default view', () => {
    expect(defaultGraphView()).toEqual({ xMin: -6.5, xMax: 6.5, yMin: -4, yMax: 4 })
  })
})
