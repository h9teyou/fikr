import { describe, expect, it } from 'vitest'
import {
  clampZoom,
  fitBounds,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  resetView,
  screenToWorld,
  worldToScreen,
  zoomAt,
  zoomPercent,
} from '../src/engine/viewport'

describe('viewport transforms', () => {
  const view = { x: 40, y: 20, zoom: 2 }

  it('round-trips between screen and world coordinates', () => {
    const world = screenToWorld(view, 120, 80)
    expect(world).toEqual({ x: 40, y: 30 })
    expect(worldToScreen(view, world.x, world.y)).toEqual({ x: 120, y: 80 })
  })

  it('keeps the pixel under the cursor fixed while zooming', () => {
    const next = zoomAt(view, 120, 80, 4)
    const before = screenToWorld(view, 120, 80)
    const after = screenToWorld(next, 120, 80)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
    expect(next.zoom).toBe(4)
  })

  it('clamps zoom to the supported range', () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM)
    expect(clampZoom(100)).toBe(MAX_ZOOM)
    expect(clampZoom(1.5)).toBe(1.5)
    expect(zoomAt(view, 0, 0, 100).zoom).toBe(MAX_ZOOM)
  })

  it('pans without touching zoom', () => {
    expect(panBy(view, 10, -5)).toEqual({ x: 50, y: 15, zoom: 2 })
  })

  it('centers bounds when fitting', () => {
    const fit = fitBounds({ x: 100, y: 100, w: 200, h: 100 }, 1000, 800, 80, 1)
    const center = screenToWorld(fit, 500, 400)
    expect(center.x).toBeCloseTo(200)
    expect(center.y).toBeCloseTo(150)
    expect(fit.zoom).toBeLessThanOrEqual(1)
    expect(fit.zoom).toBeGreaterThan(0)
  })

  it('resets to a centered 100% view', () => {
    expect(resetView(1000, 800)).toEqual({ x: 500, y: 400, zoom: 1 })
    expect(zoomPercent({ x: 0, y: 0, zoom: 0.923 })).toBe(92)
  })
})
