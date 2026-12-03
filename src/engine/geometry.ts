import type { Element, Point, Rect } from './types'

export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  }
}

export function expandRect(rect: Rect, amount: number): Rect {
  return { x: rect.x - amount, y: rect.y - amount, w: rect.w + amount * 2, h: rect.h + amount * 2 }
}

export function unionRects(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/**
 * A live drag preview only contains the elements that are actually moving.
 * Merge it into the full document by id so a moved image or graph does not
 * replace every other stroke, shape and text element on commit.
 */
export function applyElementPreview(base: Element[], preview: Element[]): Element[] {
  const byId = new Map(preview.map((element) => [element.id, element]))
  const merged = base.map((element) => byId.get(element.id) ?? element)
  const known = new Set(base.map((element) => element.id))
  for (const element of preview) {
    if (!known.has(element.id)) merged.push(element)
  }
  return merged
}

export function pointInRect(point: { x: number; y: number }, rect: Rect, tolerance = 0): boolean {
  return (
    point.x >= rect.x - tolerance &&
    point.x <= rect.x + rect.w + tolerance &&
    point.y >= rect.y - tolerance &&
    point.y <= rect.y + rect.h + tolerance
  )
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function distanceToSegment(
  point: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return distance(point, a)
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

export function elementBounds(element: Element): Rect {
  switch (element.type) {
    case 'stroke': {
      let minX = Number.POSITIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const point of element.points) {
        if (point.x < minX) minX = point.x
        if (point.y < minY) minY = point.y
        if (point.x > maxX) maxX = point.x
        if (point.y > maxY) maxY = point.y
      }
      if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 }
      const pad = element.width / 2 + 1
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
    }
    case 'shape':
      return normalizeRect(element.x, element.y, element.x + element.w, element.y + element.h)
    case 'text':
    case 'image':
    case 'graph':
      return { x: element.x, y: element.y, w: element.w, h: element.h }
  }
}

export function boundsOfElements(elements: Element[]): Rect | null {
  let bounds: Rect | null = null
  for (const element of elements) {
    bounds = unionRects(bounds, elementBounds(element))
  }
  return bounds
}

export function strokeDistance(point: { x: number; y: number }, element: Extract<Element, { type: 'stroke' }>): number {
  let best = Number.POSITIVE_INFINITY
  if (element.points.length === 0) return best
  if (element.points.length === 1) return distance(point, element.points[0])
  for (let index = 1; index < element.points.length; index += 1) {
    const a = element.points[index - 1]
    const b = element.points[index]
    best = Math.min(best, distanceToSegment(point, a, b))
  }
  return best
}

function ellipseEdgeDistance(point: { x: number; y: number }, rect: Rect, segments = 72): number {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const rx = rect.w / 2
  const ry = rect.h / 2
  if (rx < 0.01 || ry < 0.01) return Number.POSITIVE_INFINITY
  let best = Number.POSITIVE_INFINITY
  let previous = { x: cx + rx, y: cy }
  for (let index = 1; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2
    const next = { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
    best = Math.min(best, distanceToSegment(point, previous, next))
    previous = next
  }
  return best
}

export function hitTestElement(
  element: Element,
  point: { x: number; y: number },
  tolerance: number,
): boolean {
  switch (element.type) {
    case 'stroke':
      return strokeDistance(point, element) <= element.width / 2 + tolerance
    case 'shape': {
      const rect = normalizeRect(element.x, element.y, element.x + element.w, element.y + element.h)
      if (element.shape === 'line' || element.shape === 'arrow') {
        return (
          distanceToSegment(
            point,
            { x: element.x, y: element.y },
            { x: element.x + element.w, y: element.y + element.h },
          ) <=
          element.width / 2 + tolerance + 4
        )
      }
      if (element.fill && pointInRect(point, rect)) return true
      if (element.shape === 'rect') {
        const edge =
          pointInRect(point, rect, tolerance) &&
          !pointInRect(point, {
            x: rect.x + tolerance,
            y: rect.y + tolerance,
            w: Math.max(0, rect.w - tolerance * 2),
            h: Math.max(0, rect.h - tolerance * 2),
          })
        return edge
      }
      return ellipseEdgeDistance(point, rect) <= element.width / 2 + tolerance + 3
    }
    case 'text':
    case 'image':
    case 'graph':
      return pointInRect(point, elementBounds(element), tolerance)
  }
}

export function topElementAt(elements: Element[], point: { x: number; y: number }, tolerance: number) {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    if (hitTestElement(elements[index], point, tolerance)) return elements[index]
  }
  return null
}

export function translateElement(element: Element, dx: number, dy: number): Element {
  switch (element.type) {
    case 'stroke':
      return {
        ...element,
        points: element.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })),
      }
    case 'shape':
    case 'text':
    case 'image':
    case 'graph':
      return { ...element, x: element.x + dx, y: element.y + dy }
  }
}

export function scaleElementToBounds(element: Element, from: Rect, to: Rect): Element {
  const sx = from.w === 0 ? 1 : to.w / from.w
  const sy = from.h === 0 ? 1 : to.h / from.h
  const mapX = (x: number) => to.x + (x - from.x) * sx
  const mapY = (y: number) => to.y + (y - from.y) * sy

  switch (element.type) {
    case 'stroke':
      return {
        ...element,
        points: element.points.map((point) => ({
          ...point,
          x: mapX(point.x),
          y: mapY(point.y),
        })),
        width: Math.max(1, element.width * ((sx + sy) / 2)),
      }
    case 'shape': {
      const x1 = mapX(element.x)
      const y1 = mapY(element.y)
      const x2 = mapX(element.x + element.w)
      const y2 = mapY(element.y + element.h)
      if (element.shape === 'rect' || element.shape === 'ellipse') {
        const rect = normalizeRect(x1, y1, x2, y2)
        return { ...element, ...rect, width: Math.max(1, element.width * ((sx + sy) / 2)) }
      }
      return { ...element, x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
    }
    case 'text':
      return {
        ...element,
        x: mapX(element.x),
        y: mapY(element.y),
        w: Math.max(24, element.w * sx),
        h: Math.max(element.size, element.h * sy),
        size: Math.max(8, element.size * sy),
      }
    case 'image':
    case 'graph':
      return {
        ...element,
        x: mapX(element.x),
        y: mapY(element.y),
        w: Math.max(80, element.w * sx),
        h: Math.max(60, element.h * sy),
      }
  }
}

export function rectFromPoints(points: Point[]): Rect {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

export function selectElementsInRect(elements: Element[], rect: Rect): string[] {
  return elements.filter((element) => rectsIntersect(elementBounds(element), rect)).map((element) => element.id)
}
