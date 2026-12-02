import type { Rect, Viewport } from './types'

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function screenToWorld(view: Viewport, sx: number, sy: number) {
  return {
    x: (sx - view.x) / view.zoom,
    y: (sy - view.y) / view.zoom,
  }
}

export function worldToScreen(view: Viewport, wx: number, wy: number) {
  return {
    x: wx * view.zoom + view.x,
    y: wy * view.zoom + view.y,
  }
}

export function zoomAt(view: Viewport, sx: number, sy: number, nextZoom: number): Viewport {
  const zoom = clampZoom(nextZoom)
  const world = screenToWorld(view, sx, sy)
  return {
    zoom,
    x: sx - world.x * zoom,
    y: sy - world.y * zoom,
  }
}

export function panBy(view: Viewport, dx: number, dy: number): Viewport {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

export function fitBounds(
  bounds: Rect,
  width: number,
  height: number,
  padding = 80,
  maxZoom = 1,
): Viewport {
  const availableW = Math.max(40, width - padding * 2)
  const availableH = Math.max(40, height - padding * 2)
  const zoom = clampZoom(Math.min(availableW / Math.max(bounds.w, 1), availableH / Math.max(bounds.h, 1), maxZoom))
  const centerX = bounds.x + bounds.w / 2
  const centerY = bounds.y + bounds.h / 2
  return {
    zoom,
    x: width / 2 - centerX * zoom,
    y: height / 2 - centerY * zoom,
  }
}

export function resetView(width: number, height: number): Viewport {
  return { x: width / 2, y: height / 2, zoom: 1 }
}

export function zoomPercent(view: Viewport): number {
  return Math.round(view.zoom * 100)
}
