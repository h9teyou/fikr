import { describe, expect, it } from 'vitest'
import type { StrokeElement } from '../src/engine/types'
import { getStrokeOutline } from '../src/engine/strokes'

function stroke(): StrokeElement {
  return {
    id: 'stroke-1',
    type: 'stroke',
    points: [{ x: 0, y: 0, pressure: 0.5 }],
    color: 'ink',
    width: 4,
    tool: 'pen',
  }
}

describe('getStrokeOutline', () => {
  it('reuses the outline while the element is unchanged', () => {
    const element = stroke()
    const first = getStrokeOutline(element)
    expect(getStrokeOutline(element)).toBe(first)
  })

  it('recomputes the outline when points are appended in place', () => {
    const element = stroke()
    const single = getStrokeOutline(element)
    element.points.push({ x: 40, y: 0, pressure: 0.5 })
    const grown = getStrokeOutline(element)
    expect(grown).not.toBe(single)
    expect(grown).not.toEqual(single)
  })

  it('recomputes when the last point moves', () => {
    const element = stroke()
    element.points.push({ x: 40, y: 0, pressure: 0.5 })
    const before = getStrokeOutline(element)
    element.points[1] = { x: 60, y: 20, pressure: 0.5 }
    const after = getStrokeOutline(element)
    expect(after).not.toBe(before)
  })
})
