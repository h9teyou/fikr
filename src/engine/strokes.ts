import { getStroke } from 'perfect-freehand'
import type { Point, StrokeElement } from './types'

const cache = new WeakMap<StrokeElement, number[][]>()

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
  const cached = cache.get(element)
  if (cached) return cached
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
  cache.set(element, outline)
  return outline
}

export function strokeOpacity(element: StrokeElement): number {
  return element.tool === 'highlighter' ? 0.34 : 1
}
