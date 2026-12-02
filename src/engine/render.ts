import type { Element, GridStyle, Rect, Theme, Viewport } from './types'
import { THEME_COLORS, inkColor, withAlpha } from './colors'
import { elementBounds, unionRects } from './geometry'
import { getStrokeOutline, strokeOpacity } from './strokes'
import { TEXT_LINE_HEIGHT, textFont, wrapText } from './text'
import {
  GRAPH_HEADER,
  effectiveGraphView,
  formatTick,
  graphPlotRect,
  niceStep,
  plotExpressions,
  tickValues,
  pointToData,
  type PlotRect,
} from './graph/plot'
import { compileExpression } from './graph/parser'
import { getLoadedImage } from '../lib/images'

export interface GraphHover {
  graphId: string
  x: number
  y: number
}

export interface GestureCursor {
  x: number
  y: number
  state: 'idle' | 'draw' | 'pause' | 'erase'
  label?: string
}

export interface Scene {
  width: number
  height: number
  dpr: number
  view: Viewport
  theme: Theme
  locale: string
  grid: GridStyle
  elements: Element[]
  selectedIds?: string[]
  showSelection?: boolean
  marquee?: Rect | null
  editingTextId?: string | null
  hover?: GraphHover | null
  gesture?: GestureCursor | null
  showGrid?: boolean
}

export function renderScene(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const colors = THEME_COLORS[scene.theme]
  ctx.save()
  ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0)
  ctx.clearRect(0, 0, scene.width, scene.height)
  ctx.fillStyle = colors.canvas
  ctx.fillRect(0, 0, scene.width, scene.height)

  if (scene.showGrid !== false) {
    drawGrid(ctx, scene)
  }

  ctx.save()
  ctx.translate(scene.view.x, scene.view.y)
  ctx.scale(scene.view.zoom, scene.view.zoom)
  for (const element of scene.elements) {
    if (element.type === 'text' && element.id === scene.editingTextId) continue
    drawElement(ctx, element, scene)
  }
  ctx.restore()

  if (scene.showSelection !== false && scene.selectedIds && scene.selectedIds.length > 0) {
    drawSelection(ctx, scene)
  }
  if (scene.marquee) drawMarquee(ctx, scene, scene.marquee)
  if (scene.gesture) drawGestureCursor(ctx, scene, scene.gesture)
  ctx.restore()
}

function drawGrid(ctx: CanvasRenderingContext2D, scene: Scene): void {
  if (scene.grid === 'plain') return
  const colors = THEME_COLORS[scene.theme]
  const { view, width, height } = scene
  let step = 28 * view.zoom
  while (step < 10) step *= 5
  while (step > 160) step /= 2
  const major = step * 5
  const offsetX = ((view.x % step) + step) % step
  const offsetY = ((view.y % step) + step) % step

  if (scene.grid === 'dots') {
    ctx.fillStyle = colors.gridMajor
    const dot = view.zoom < 0.35 ? 1.2 : 1.4
    for (let x = offsetX; x < width; x += step) {
      for (let y = offsetY; y < height; y += step) {
        ctx.fillRect(Math.round(x), Math.round(y), dot, dot)
      }
    }
    return
  }

  ctx.lineWidth = 1
  ctx.strokeStyle = colors.gridMinor
  ctx.beginPath()
  let index = 0
  for (let x = offsetX; x < width; x += step, index += 1) {
    if (index % 5 === 0) continue
    const px = Math.round(x) + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, height)
  }
  index = 0
  for (let y = offsetY; y < height; y += step, index += 1) {
    if (index % 5 === 0) continue
    const py = Math.round(y) + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(width, py)
  }
  ctx.stroke()

  ctx.strokeStyle = colors.gridMajor
  ctx.beginPath()
  index = 0
  for (let x = offsetX; x < width; x += step, index += 1) {
    if (index % 5 !== 0) continue
    const px = Math.round(x) + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, height)
  }
  index = 0
  for (let y = offsetY; y < height; y += step, index += 1) {
    if (index % 5 !== 0) continue
    const py = Math.round(y) + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(width, py)
  }
  ctx.stroke()
}

function drawElement(ctx: CanvasRenderingContext2D, element: Element, scene: Scene): void {
  switch (element.type) {
    case 'stroke':
      drawStroke(ctx, element, scene.theme)
      break
    case 'shape':
      drawShape(ctx, element, scene.theme)
      break
    case 'text':
      drawText(ctx, element, scene.theme)
      break
    case 'image':
      drawImage(ctx, element, scene.theme)
      break
    case 'graph':
      drawGraph(ctx, element, scene)
      break
  }
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  element: Extract<Element, { type: 'stroke' }>,
  theme: Theme,
): void {
  if (element.points.length === 0) return
  ctx.save()
  ctx.fillStyle = withAlpha(inkColor(theme, element.color), strokeOpacity(element))
  ctx.strokeStyle = inkColor(theme, element.color)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (element.straight && element.points.length >= 2) {
    const start = element.points[0]
    const end = element.points[element.points.length - 1]
    ctx.lineWidth = element.width
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
  } else {
    const outline = getStrokeOutline(element)
    if (outline.length > 1) {
      ctx.beginPath()
      ctx.moveTo(outline[0][0], outline[0][1])
      for (let index = 1; index < outline.length; index += 1) {
        ctx.lineTo(outline[index][0], outline[index][1])
      }
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  element: Extract<Element, { type: 'shape' }>,
  theme: Theme,
): void {
  const color = inkColor(theme, element.color)
  const width = Math.max(0.75, element.width)
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = withAlpha(color, theme === 'dark' ? 0.18 : 0.12)
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (element.shape === 'line' || element.shape === 'arrow') {
    const x1 = element.x
    const y1 = element.y
    const x2 = element.x + element.w
    const y2 = element.y + element.h
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    if (element.shape === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1)
      const size = Math.max(11, width * 4.2)
      ctx.beginPath()
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - Math.cos(angle - 0.45) * size, y2 - Math.sin(angle - 0.45) * size)
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - Math.cos(angle + 0.45) * size, y2 - Math.sin(angle + 0.45) * size)
      ctx.stroke()
    }
    ctx.restore()
    return
  }

  const x = Math.min(element.x, element.x + element.w)
  const y = Math.min(element.y, element.y + element.h)
  const w = Math.abs(element.w)
  const h = Math.abs(element.h)
  ctx.beginPath()
  if (element.shape === 'rect') {
    ctx.roundRect(x, y, w, h, Math.min(4, w / 4, h / 4))
  } else {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  }
  if (element.fill) ctx.fill()
  ctx.stroke()
  ctx.restore()
}

function drawText(
  ctx: CanvasRenderingContext2D,
  element: Extract<Element, { type: 'text' }>,
  theme: Theme,
): void {
  ctx.save()
  ctx.fillStyle = inkColor(theme, element.color)
  ctx.font = textFont(element.size)
  ctx.textBaseline = 'top'
  ctx.textAlign = 'start'
  const lines = wrapText(ctx, element.text, Math.max(20, element.w))
  lines.forEach((line, index) => {
    ctx.fillText(line, element.x, element.y + index * element.size * TEXT_LINE_HEIGHT)
  })
  ctx.restore()
}

function drawImage(
  ctx: CanvasRenderingContext2D,
  element: Extract<Element, { type: 'image' }>,
  theme: Theme,
): void {
  const colors = THEME_COLORS[theme]
  const image = getLoadedImage(element.src)
  const radius = Math.min(8, element.w / 8, element.h / 8)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(element.x, element.y, element.w, element.h, radius)
  ctx.clip()
  ctx.fillStyle = colors.surface
  ctx.fillRect(element.x, element.y, element.w, element.h)
  if (image) {
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, element.x, element.y, element.w, element.h)
  } else {
    ctx.strokeStyle = colors.borderStrong
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(element.x, element.y)
    ctx.lineTo(element.x + element.w, element.y + element.h)
    ctx.moveTo(element.x + element.w, element.y)
    ctx.lineTo(element.x, element.y + element.h)
    ctx.stroke()
  }
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(element.x, element.y, element.w, element.h, radius)
  ctx.strokeStyle = colors.borderStrong
  ctx.lineWidth = 1 / 1
  ctx.stroke()
  ctx.restore()
}

function drawGraph(
  ctx: CanvasRenderingContext2D,
  graph: Extract<Element, { type: 'graph' }>,
  scene: Scene,
): void {
  const theme = scene.theme
  const colors = THEME_COLORS[theme]
  const radius = 14
  const zoom = scene.view.zoom
  const hair = 1 / zoom
  const plot = graphPlotRect(graph)
  const view = effectiveGraphView(graph.view, plot.w, plot.h)

  ctx.save()
  ctx.shadowColor = colors.shadow
  ctx.shadowBlur = 18 / zoom
  ctx.shadowOffsetY = 5 / zoom
  ctx.fillStyle = colors.surface
  ctx.beginPath()
  ctx.roundRect(graph.x, graph.y, graph.w, graph.h, radius)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(graph.x, graph.y, graph.w, graph.h, radius)
  ctx.clip()

  ctx.fillStyle = theme === 'dark' ? colors.canvas : colors.canvas
  ctx.fillRect(plot.x, plot.y, plot.w, plot.h)

  drawGraphGrid(ctx, plot, view, theme, scene.locale, zoom)

  ctx.save()
  ctx.beginPath()
  ctx.rect(plot.x, plot.y, plot.w, plot.h)
  ctx.clip()
  const curves = plotExpressions(graph.expressions, view, plot.w, plot.h, graph.params)
  for (const curve of curves) {
    const color = inkColor(theme, curve.expression.color)
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = Math.max(1.4, curve.expression.width)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.setLineDash(dashPattern(curve.expression.dash, zoom))
    for (const segment of curve.segments) {
      if (segment.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(plot.x + segment[0].x, plot.y + segment[0].y)
      for (let index = 1; index < segment.length; index += 1) {
        ctx.lineTo(plot.x + segment[index].x, plot.y + segment[index].y)
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
  }
  ctx.restore()

  if (graph.expressions.length === 0) {
    ctx.fillStyle = colors.textTertiary
    ctx.font = textFont(13)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('y = f(x)', plot.x + plot.w / 2, plot.y + plot.h / 2)
  }

  if (scene.hover?.graphId === graph.id) {
    drawGraphHover(ctx, graph, plot, view, scene)
  }

  ctx.strokeStyle = colors.borderStrong
  ctx.lineWidth = hair
  ctx.beginPath()
  ctx.roundRect(graph.x, graph.y, graph.w, graph.h, radius)
  ctx.stroke()

  ctx.fillStyle = colors.textSecondary
  ctx.font = textFont(13, 600)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'start'
  ctx.fillText(scene.locale === 'ru' ? 'График' : 'Graph', graph.x + 14, graph.y + GRAPH_HEADER / 2 + 1)
  ctx.font = textFont(11)
  ctx.fillStyle = colors.textTertiary
  ctx.textAlign = 'end'
  const countLabel = `${graph.expressions.filter((expression) => expression.visible).length}`
  ctx.fillText(countLabel, graph.x + graph.w - 16, graph.y + GRAPH_HEADER / 2 + 1)
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = colors.border
  ctx.lineWidth = hair
  ctx.beginPath()
  ctx.moveTo(graph.x + 1, graph.y + GRAPH_HEADER)
  ctx.lineTo(graph.x + graph.w - 1, graph.y + GRAPH_HEADER)
  ctx.stroke()
  ctx.restore()
}

function dashPattern(dash: 'solid' | 'dashed' | 'dotted', zoom: number): number[] {
  if (dash === 'dashed') return [8 / zoom, 6 / zoom]
  if (dash === 'dotted') return [1.5 / zoom, 5 / zoom]
  return []
}

function drawGraphGrid(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  view: { xMin: number; xMax: number; yMin: number; yMax: number },
  theme: Theme,
  locale: string,
  zoom: number,
): void {
  const colors = THEME_COLORS[theme]
  const hair = 1 / zoom
  const xStep = niceStep(view.xMax - view.xMin, plot.w)
  const yStep = niceStep(view.yMax - view.yMin, plot.h)
  const xTicks = tickValues(view.xMin, view.xMax, xStep)
  const yTicks = tickValues(view.yMin, view.yMax, yStep)

  const mapX = (x: number) => plot.x + ((x - view.xMin) / (view.xMax - view.xMin)) * plot.w
  const mapY = (y: number) => plot.y + plot.h - ((y - view.yMin) / (view.yMax - view.yMin)) * plot.h

  ctx.lineWidth = hair
  ctx.strokeStyle = withAlpha(colors.gridMinor, theme === 'dark' ? 0.55 : 0.7)
  ctx.beginPath()
  for (const x of xTicks) {
    const px = Math.round(mapX(x)) + 0.5
    ctx.moveTo(px, plot.y)
    ctx.lineTo(px, plot.y + plot.h)
  }
  for (const y of yTicks) {
    const py = Math.round(mapY(y)) + 0.5
    ctx.moveTo(plot.x, py)
    ctx.lineTo(plot.x + plot.w, py)
  }
  ctx.stroke()

  ctx.strokeStyle = withAlpha(colors.gridMajor, theme === 'dark' ? 0.75 : 0.9)
  ctx.beginPath()
  if (view.xMin <= 0 && view.xMax >= 0) {
    const axis = Math.round(mapX(0)) + 0.5
    ctx.moveTo(axis, plot.y)
    ctx.lineTo(axis, plot.y + plot.h)
  }
  if (view.yMin <= 0 && view.yMax >= 0) {
    const axis = Math.round(mapY(0)) + 0.5
    ctx.moveTo(plot.x, axis)
    ctx.lineTo(plot.x + plot.w, axis)
  }
  ctx.stroke()

  ctx.fillStyle = colors.textTertiary
  ctx.font = textFont(10)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const xAxisY = view.yMin <= 0 && view.yMax >= 0 ? mapY(0) : plot.y + plot.h - 2
  for (const x of xTicks) {
    if (Math.abs(x) < xStep * 1e-8) continue
    const px = mapX(x)
    if (px < plot.x + 8 || px > plot.x + plot.w - 8) continue
    const labelY = Math.min(plot.y + plot.h - 12, xAxisY + 3)
    ctx.fillText(formatTick(x, xStep, locale), px, labelY)
  }
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const y of yTicks) {
    if (Math.abs(y) < yStep * 1e-8) continue
    const py = mapY(y)
    if (py < plot.y + 7 || py > plot.y + plot.h - 7) continue
    const labelX = view.xMin <= 0 && view.xMax >= 0 ? mapX(0) - 4 : plot.x + 2
    ctx.fillText(formatTick(y, yStep, locale), labelX, py)
  }
}

function drawGraphHover(
  ctx: CanvasRenderingContext2D,
  graph: Extract<Element, { type: 'graph' }>,
  plot: PlotRect,
  view: { xMin: number; xMax: number; yMin: number; yMax: number },
  scene: Scene,
): void {
  if (!scene.hover) return
  const theme = scene.theme
  const colors = THEME_COLORS[theme]
  const localX = scene.hover.x - plot.x
  const localY = scene.hover.y - plot.y
  if (localX < 0 || localY < 0 || localX > plot.w || localY > plot.h) return
  const data = pointToData(localX, localY, view, plot.w, plot.h)
  let best: { x: number; y: number; color: string; input: string } | null = null
  for (const expression of graph.expressions) {
    if (!expression.visible) continue
    const compiled = compileExpression(expression.input)
    if (!compiled.ok) continue
    const y = compiled.evaluate(data.x, graph.params)
    if (!Number.isFinite(y)) continue
    const py = plot.h - ((y - view.yMin) / (view.yMax - view.yMin)) * plot.h
    if (py < -plot.h || py > plot.h * 2) continue
    const distance = Math.abs(py - localY)
    if (!best || distance < Math.abs(best.y - localY)) {
      best = { x: localX, y: py, color: inkColor(theme, expression.color), input: expression.input }
    }
  }
  if (!best) return
  const px = plot.x + best.x
  const py = plot.y + best.y
  ctx.save()
  ctx.strokeStyle = withAlpha(colors.textTertiary, 0.55)
  ctx.lineWidth = 1 / scene.view.zoom
  ctx.setLineDash([3 / scene.view.zoom, 4 / scene.view.zoom])
  ctx.beginPath()
  ctx.moveTo(px, plot.y)
  ctx.lineTo(px, plot.y + plot.h)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = best.color
  ctx.beginPath()
  ctx.arc(px, py, 4 / scene.view.zoom, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawSelection(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const selected = new Set(scene.selectedIds)
  const elements = scene.elements.filter((element) => selected.has(element.id))
  let bounds: Rect | null = null
  for (const element of elements) bounds = unionRects(bounds, elementBounds(element))
  if (!bounds) return
  const colors = THEME_COLORS[scene.theme]
  const zoom = scene.view.zoom
  const x = bounds.x * zoom + scene.view.x
  const y = bounds.y * zoom + scene.view.y
  const w = bounds.w * zoom
  const h = bounds.h * zoom

  ctx.save()
  ctx.strokeStyle = colors.accent
  ctx.fillStyle = withAlpha(colors.accent, 0.06)
  ctx.lineWidth = 1.25
  if (elements.length > 1) {
    ctx.fillRect(x, y, w, h)
  }
  ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h))

  if (elements.length === 1) {
    const handles = selectionHandles(x, y, w, h)
    for (const handle of handles) {
      ctx.fillStyle = colors.surface
      ctx.strokeStyle = colors.accent
      ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.roundRect(handle.x - 4, handle.y - 4, 8, 8, 2)
      ctx.fill()
      ctx.stroke()
    }
  }
  ctx.restore()
}

export function selectionHandles(x: number, y: number, w: number, h: number) {
  return [
    { x, y, cursor: 'nwse-resize' },
    { x: x + w / 2, y, cursor: 'ns-resize' },
    { x: x + w, y, cursor: 'nesw-resize' },
    { x: x + w, y: y + h / 2, cursor: 'ew-resize' },
    { x: x + w, y: y + h, cursor: 'nwse-resize' },
    { x: x + w / 2, y: y + h, cursor: 'ns-resize' },
    { x, y: y + h, cursor: 'nesw-resize' },
    { x, y: y + h / 2, cursor: 'ew-resize' },
  ]
}

function drawMarquee(ctx: CanvasRenderingContext2D, scene: Scene, rect: Rect): void {
  const colors = THEME_COLORS[scene.theme]
  ctx.save()
  ctx.fillStyle = withAlpha(colors.accent, 0.08)
  ctx.strokeStyle = colors.accent
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.strokeRect(Math.round(rect.x) + 0.5, Math.round(rect.y) + 0.5, Math.round(rect.w), Math.round(rect.h))
  ctx.restore()
}

function drawGestureCursor(ctx: CanvasRenderingContext2D, scene: Scene, cursor: GestureCursor): void {
  const colors = THEME_COLORS[scene.theme]
  const color = cursor.state === 'erase' ? colors.danger : colors.accent
  ctx.save()
  ctx.lineWidth = 2
  ctx.strokeStyle = withAlpha(color, 0.9)
  ctx.fillStyle = withAlpha(color, 0.1)
  if (cursor.state === 'erase') {
    ctx.beginPath()
    ctx.roundRect(cursor.x - 14, cursor.y - 14, 28, 28, 6)
    ctx.fill()
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.arc(cursor.x, cursor.y, 14, 0, Math.PI * 2)
    ctx.fill()
    if (cursor.state === 'pause') ctx.setLineDash([3, 4])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(cursor.x, cursor.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  if (cursor.label) {
    ctx.font = '500 12px "Inter Variable", Inter, system-ui, sans-serif'
    const width = ctx.measureText(cursor.label).width + 16
    ctx.fillStyle = colors.surfaceRaised
    ctx.strokeStyle = colors.border
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(cursor.x + 22, cursor.y - 12, width, 24, 8)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = colors.textSecondary
    ctx.textBaseline = 'middle'
    ctx.fillText(cursor.label, cursor.x + 30, cursor.y + 1)
  }
  ctx.restore()
}

export function renderThumbnail(
  canvas: HTMLCanvasElement,
  elements: Element[],
  theme: Theme,
  grid: GridStyle,
  view: Viewport,
  width: number,
  height: number,
  locale = 'en',
): string {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  renderScene(ctx, {
    width,
    height,
    dpr,
    view,
    theme,
    locale,
    grid,
    elements,
    showSelection: false,
    hover: null,
    gesture: null,
  })
  return canvas.toDataURL('image/jpeg', 0.72)
}
