import { getStroke } from 'perfect-freehand'
import type { Point, StrokeElement } from './types'

interface CachedOutline {
  outline: number[][]
  count: number
  lastX: number
  lastY: number
}

// Draft strokes grow in place while the pointer moves, so the cache key must
// include the point count and the last point. A plain WeakMap lookup would
// keep returning the one-point outline computed on pointerdown.
const cache = new WeakMap<StrokeElement, CachedOutline>()

function simplify(points: Point[]): Point[] {
  if (points.length < 3) return points
  const result: Point[] = [points[0]]
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = result[result.length - 1]
    const point = points[index]
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.35) result.push(point)
  }
  const last = points[points.length - 1]
  const previous = result[result.length - 1]
  if (previous !== last) result.push(last)
  return result
}

export function getStrokeOutline(element: StrokeElement): number[][] {
  const last = element.points[element.points.length - 1]
  if (!last) return []
  const cached = cache.get(element)
  if (
    cached &&
    cached.count === element.points.length &&
    cached.lastX === last.x &&
    cached.lastY === last.y
  ) {
    return cached.outline
  }
  const points = simplify(element.points)
  const isHighlighter = element.tool === 'highlighter'
  const outline = getStroke(
    points.map((point) => [point.x, point.y, point.pressure]),
    {
      size: element.width,
      thinning: isHighlighter ? 0 : 0.58,
      smoothing: isHighlighter ? 0.62 : 0.52,
      streamline: isHighlighter ? 0.55 : 0.4,
      easing: (t) => t,
      simulatePressure: false,
      last: true,
      start: { taper: 0, cap: true },
      end: { taper: isHighlighter ? 0 : element.width * 1.4, cap: true },
    },
  )
  cache.set(element, {
    outline,
    count: element.points.length,
    lastX: last.x,
    lastY: last.y,
  })
  return outline
}

export function strokeOpacity(element: StrokeElement): number {
  return element.tool === 'highlighter' ? 0.34 : 1
}
