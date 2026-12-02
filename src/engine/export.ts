import type { Board, Theme } from './types'
import { boundsOfElements } from './geometry'
import { renderScene } from './render'
import { ensureImages } from '../lib/images'

export async function boardPng(
  board: Board,
  theme: Theme,
  locale: string,
): Promise<string> {
  await ensureImages(
    board.elements
      .filter((element): element is Extract<typeof element, { type: 'image' }> => element.type === 'image')
      .map((element) => element.src),
  )
  const bounds = boundsOfElements(board.elements) ?? { x: -400, y: -300, w: 800, h: 600 }
  const padding = 64
  const width = Math.max(240, bounds.w + padding * 2)
  const height = Math.max(180, bounds.h + padding * 2)
  const scale = Math.min(2, 8192 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  renderScene(ctx, {
    width,
    height,
    dpr: scale,
    view: { x: padding - bounds.x, y: padding - bounds.y, zoom: 1 },
    theme,
    locale,
    grid: board.grid,
    elements: board.elements,
    showSelection: false,
    hover: null,
    gesture: null,
  })
  return canvas.toDataURL('image/png')
}

export async function boardThumbnail(
  board: Board,
  theme: Theme,
  locale: string,
  width = 640,
  height = 480,
): Promise<string> {
  await ensureImages(
    board.elements
      .filter((element): element is Extract<typeof element, { type: 'image' }> => element.type === 'image')
      .map((element) => element.src),
  )
  const bounds = boundsOfElements(board.elements)
  let view = { x: width / 2, y: height / 2, zoom: 1 }
  if (bounds) {
    const padding = 44
    const zoom = Math.min(
      1.1,
      (width - padding * 2) / Math.max(bounds.w, 1),
      (height - padding * 2) / Math.max(bounds.h, 1),
    )
    const cx = bounds.x + bounds.w / 2
    const cy = bounds.y + bounds.h / 2
    view = { x: width / 2 - cx * zoom, y: height / 2 - cy * zoom, zoom }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  renderScene(ctx, {
    width,
    height,
    dpr: 1,
    view,
    theme,
    locale,
    grid: board.grid,
    elements: board.elements,
    showSelection: false,
    hover: null,
    gesture: null,
  })
  return canvas.toDataURL('image/jpeg', 0.76)
}
