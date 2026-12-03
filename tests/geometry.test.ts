import { describe, expect, it } from 'vitest'
import type { Element } from '../src/engine/types'
import {
  applyElementPreview,
  boundsOfElements,
  distanceToSegment,
  elementBounds,
  expandRect,
  hitTestElement,
  normalizeRect,
  pointInRect,
  rectFromPoints,
  rectsIntersect,
  scaleElementToBounds,
  selectElementsInRect,
  topElementAt,
  translateElement,
  unionRects,
} from '../src/engine/geometry'

const stroke: Element = {
  id: 'stroke-1',
  type: 'stroke',
  points: [
    { x: 0, y: 0, pressure: 0.5 },
    { x: 10, y: 0, pressure: 0.5 },
  ],
  color: 'ink',
  width: 4,
  tool: 'pen',
}

const rect: Element = {
  id: 'rect-1',
  type: 'shape',
  shape: 'rect',
  x: 20,
  y: 20,
  w: 40,
  h: 30,
  color: 'blue',
  width: 2,
  fill: false,
}

const text: Element = {
  id: 'text-1',
  type: 'text',
  x: 100,
  y: 100,
  w: 120,
  h: 40,
  text: 'Fikr',
  size: 28,
  color: 'ink',
}

describe('rect utilities', () => {
  it('normalizes negative rectangles', () => {
    expect(normalizeRect(10, 20, 0, 5)).toEqual({ x: 0, y: 5, w: 10, h: 15 })
  })

  it('expands and unions rectangles', () => {
    expect(expandRect({ x: 0, y: 0, w: 10, h: 10 }, 2)).toEqual({ x: -2, y: -2, w: 14, h: 14 })
    expect(
      unionRects({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 5, h: 5 }),
    ).toEqual({ x: 0, y: 0, w: 25, h: 10 })
    expect(unionRects(null, { x: 1, y: 2, w: 3, h: 4 })).toEqual({ x: 1, y: 2, w: 3, h: 4 })
  })

  it('detects intersections and containment', () => {
    expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true)
    expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 5, h: 5 })).toBe(false)
    expect(pointInRect({ x: 5, y: 5 }, { x: 0, y: 0, w: 10, h: 10 })).toBe(true)
    expect(pointInRect({ x: 10.5, y: 5 }, { x: 0, y: 0, w: 10, h: 10 }, 1)).toBe(true)
  })

  it('computes distance to a segment with clamping', () => {
    expect(distanceToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distanceToSegment({ x: -5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 3, y: 3 }, { x: 3, y: 3 })).toBe(1)
  })
})

describe('element bounds and hits', () => {
  it('computes padded stroke bounds', () => {
    expect(elementBounds(stroke)).toEqual({ x: -3, y: -3, w: 16, h: 6 })
  })

  it('combines bounds of many elements', () => {
    expect(boundsOfElements([stroke, rect, text])).toEqual({
      x: -3,
      y: -3,
      w: 223,
      h: 143,
    })
    expect(boundsOfElements([])).toBeNull()
  })

  it('hit-tests strokes, shapes and blocks', () => {
    expect(hitTestElement(stroke, { x: 5, y: 1 }, 0)).toBe(true)
    expect(hitTestElement(stroke, { x: 5, y: 40 }, 0)).toBe(false)
    expect(hitTestElement(rect, { x: 20, y: 20 }, 2)).toBe(true)
    expect(hitTestElement(rect, { x: 40, y: 35 }, 2)).toBe(false)
    expect(hitTestElement(text, { x: 150, y: 120 }, 0)).toBe(true)
  })

  it('returns the topmost element under a point', () => {
    const lower = { ...rect, id: 'lower', x: 0, y: 0, w: 100, h: 100 }
    const upper = { ...rect, id: 'upper', x: 10, y: 10, w: 50, h: 50 }
    expect(topElementAt([lower, upper], { x: 10, y: 10 }, 1)?.id).toBe('upper')
    expect(topElementAt([lower, upper], { x: 100, y: 100 }, 1)?.id).toBe('lower')
    expect(topElementAt([lower], { x: 500, y: 500 }, 0)).toBeNull()
  })

  it('selects elements intersecting a rectangle', () => {
    const ids = selectElementsInRect([stroke, rect, text], { x: 0, y: 0, w: 70, h: 70 })
    expect(ids).toEqual(['stroke-1', 'rect-1'])
  })
})

describe('element transforms', () => {
  it('translates strokes and blocks', () => {
    const movedStroke = translateElement(stroke, 5, 7)
    expect(movedStroke.type).toBe('stroke')
    if (movedStroke.type !== 'stroke') return
    expect(movedStroke.points[0]).toEqual({ x: 5, y: 7, pressure: 0.5 })

    const movedText = translateElement(text, 5, 7)
    expect(movedText.type).toBe('text')
    if (movedText.type !== 'text') return
    expect({ x: movedText.x, y: movedText.y }).toEqual({ x: 105, y: 107 })
  })

  it('scales elements into a target rect', () => {
    const scaled = scaleElementToBounds(rect, { x: 20, y: 20, w: 40, h: 30 }, { x: 0, y: 0, w: 80, h: 60 })
    expect(scaled.type).toBe('shape')
    if (scaled.type !== 'shape') return
    expect({ x: scaled.x, y: scaled.y, w: scaled.w, h: scaled.h }).toEqual({ x: 0, y: 0, w: 80, h: 60 })
    expect(scaled.width).toBe(4)
  })

  it('derives a rect from points', () => {
    expect(rectFromPoints(stroke.type === 'stroke' ? stroke.points : [])).toEqual({
      x: 0,
      y: 0,
      w: 10,
      h: 0,
    })
    expect(rectFromPoints([])).toEqual({ x: 0, y: 0, w: 0, h: 0 })
  })
})

describe('applyElementPreview', () => {
  const image: Element = {
    id: 'image-1',
    type: 'image',
    x: 200,
    y: 200,
    w: 160,
    h: 120,
    src: 'app://images/example.webp',
  }

  it('keeps untouched elements when only the moved image is previewed', () => {
    const moved = translateElement(image, 40, 25)
    const merged = applyElementPreview([stroke, image, text], [moved])
    expect(merged).toHaveLength(3)
    expect(merged[0]).toBe(stroke)
    expect(merged[2]).toBe(text)
    expect(merged[1]).toEqual({ ...image, x: 240, y: 225 })
  })

  it('preserves the graph pan preview without dropping strokes', () => {
    const graph: Element = {
      id: 'graph-1',
      type: 'graph',
      x: 300,
      y: 120,
      w: 360,
      h: 260,
      expressions: [],
      view: { xMin: -5, xMax: 5, yMin: -3, yMax: 3 },
      params: {},
    }
    const shifted = snapshotGraphView(graph, { xMin: -4, xMax: 6, yMin: -3, yMax: 3 })
    const merged = applyElementPreview([stroke, text, graph], [shifted])
    expect(merged).toHaveLength(3)
    expect(merged[0]).toBe(stroke)
    expect(merged[1]).toBe(text)
    expect(merged[2]).toEqual(shifted)
  })

  it('appends preview elements that are not in the document yet', () => {
    const merged = applyElementPreview([stroke], [text])
    expect(merged).toEqual([stroke, text])
  })
})

function snapshotGraphView(graph: Element, view: { xMin: number; xMax: number; yMin: number; yMax: number }): Element {
  if (graph.type !== 'graph') return graph
  return { ...graph, view }
}
