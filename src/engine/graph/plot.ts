import type { GraphElement, GraphExpression, GraphView } from '../types'
import { compileExpression } from './parser'

export const GRAPH_HEADER = 34
export const GRAPH_PAD = 12

export interface PlotRect {
  x: number
  y: number
  w: number
  h: number
}

export interface CurveSegment {
  points: { x: number; y: number }[]
  expressionId: string
}

export function graphPlotRect(graph: GraphElement): PlotRect {
  return {
    x: graph.x + GRAPH_PAD,
    y: graph.y + GRAPH_HEADER + 8,
    w: Math.max(24, graph.w - GRAPH_PAD * 2),
    h: Math.max(24, graph.h - GRAPH_HEADER - 20),
  }
}

export function effectiveGraphView(view: GraphView, width: number, height: number): GraphView {
  const xRange = view.xMax - view.xMin
  if (xRange <= 0) return view
  const centerY = (view.yMin + view.yMax) / 2
  const yRange = (xRange * height) / Math.max(width, 1)
  return {
    xMin: view.xMin,
    xMax: view.xMax,
    yMin: centerY - yRange / 2,
    yMax: centerY + yRange / 2,
  }
}

export function niceStep(range: number, pixels: number, targetPixels = 78): number {
  if (!Number.isFinite(range) || range <= 0 || pixels <= 0) return 1
  const raw = (range / pixels) * targetPixels
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)))
  const normalized = raw / magnitude
  let nice = 1
  if (normalized > 5) nice = 10
  else if (normalized > 2) nice = 5
  else if (normalized > 1) nice = 2
  return nice * magnitude
}

export function tickValues(min: number, max: number, step: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || step <= 0) return []
  const start = Math.ceil(min / step - 1e-9) * step
  const values: number[] = []
  const maxTicks = 240
  for (let value = start; value <= max + step * 1e-6 && values.length < maxTicks; value += step) {
    values.push(Math.abs(value) < step * 1e-8 ? 0 : value)
  }
  return values
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y > 0.0000001) {
    const next = x % y
    x = y
    y = next
  }
  return x || 1
}

function formatPi(value: number, step: number): string | null {
  const ratioStep = step / Math.PI
  let denominator = 1
  if (Math.abs(ratioStep - 0.25) < 1e-9 || Math.abs(ratioStep - 0.75) < 1e-9) denominator = 4
  else if (Math.abs(ratioStep - 0.5) < 1e-9 || Math.abs(ratioStep - 1.5) < 1e-9) denominator = 2
  else if (Math.abs(ratioStep - 1) < 1e-9 || Math.abs(ratioStep - 2) < 1e-9) denominator = 1
  else return null

  const scaled = Math.round((value / Math.PI) * denominator)
  if (Math.abs(scaled - (value / Math.PI) * denominator) > 1e-7) return null
  if (scaled === 0) return '0'
  const sign = scaled < 0 ? '−' : ''
  const numerator = Math.abs(scaled)
  const divisor = gcd(numerator, denominator)
  let num = numerator / divisor
  let den = denominator / divisor
  if (den === 1) {
    if (num === 1) return `${sign}π`
    return `${sign}${num}π`
  }
  if (num % den === 0) {
    const whole = num / den
    return `${sign}${whole === 1 ? '' : whole}π`
  }
  return `${sign}${num === 1 ? '' : num}π/${den}`
}

export function formatTick(value: number, step: number, locale: string): string {
  if (Math.abs(value) < step * 1e-8) return '0'
  const pi = formatPi(value, step)
  if (pi) return pi
  const decimals = Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)) + 1))
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: decimals,
    useGrouping: false,
  })
    .format(value)
    .replace('-', '−')
}

export interface PlottedCurve {
  expression: GraphExpression
  segments: { x: number; y: number }[][]
  error?: string
}

export function plotExpressions(
  expressions: GraphExpression[],
  view: GraphView,
  width: number,
  height: number,
  params: Record<string, number>,
  stepPx = 1.1,
): PlottedCurve[] {
  const result: PlottedCurve[] = []
  for (const expression of expressions) {
    if (!expression.visible) continue
    const compiled = compileExpression(expression.input)
    if (!compiled.ok) {
      result.push({ expression, segments: [], error: compiled.error })
      continue
    }
    const segments: { x: number; y: number }[][] = []
    let current: { x: number; y: number }[] = []
    let previousY = Number.NaN
    const xRange = view.xMax - view.xMin
    const yRange = view.yMax - view.yMin
    for (let px = 0; px <= width; px += stepPx) {
      const x = view.xMin + (px / width) * xRange
      let y: number
      try {
        y = compiled.evaluate(x, params)
      } catch {
        y = Number.NaN
      }
      const valid = Number.isFinite(y) && Math.abs(y) < 1e12
      if (!valid) {
        if (current.length > 1) segments.push(current)
        current = []
        previousY = Number.NaN
        continue
      }
      const py = height - ((y - view.yMin) / yRange) * height
      const jump = Number.isNaN(previousY) ? 0 : Math.abs(py - previousY)
      if (jump > height * 3) {
        if (current.length > 1) segments.push(current)
        current = []
      }
      current.push({ x: px, y: py })
      previousY = py
      if (py < -height * 4 || py > height * 5) {
        if (current.length > 1) segments.push(current)
        current = []
        previousY = Number.NaN
      }
    }
    if (current.length > 1) segments.push(current)
    result.push({ expression, segments })
  }
  return result
}

export function pointToData(
  px: number,
  py: number,
  view: GraphView,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: view.xMin + (px / width) * (view.xMax - view.xMin),
    y: view.yMax - (py / height) * (view.yMax - view.yMin),
  }
}

export function dataToPoint(
  x: number,
  y: number,
  view: GraphView,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: ((x - view.xMin) / (view.xMax - view.xMin)) * width,
    y: height - ((y - view.yMin) / (view.yMax - view.yMin)) * height,
  }
}

export function graphParams(graph: GraphElement): string[] {
  const names = new Set<string>()
  for (const expression of graph.expressions) {
    const compiled = compileExpression(expression.input)
    if (compiled.ok) compiled.params.forEach((name) => names.add(name))
  }
  return [...names].sort()
}

export function clampGraphView(view: GraphView): GraphView {
  const xRange = Math.min(1e9, Math.max(1e-6, view.xMax - view.xMin))
  const yRange = Math.min(1e9, Math.max(1e-6, view.yMax - view.yMin))
  const cx = (view.xMin + view.xMax) / 2
  const cy = (view.yMin + view.yMax) / 2
  return {
    xMin: cx - xRange / 2,
    xMax: cx + xRange / 2,
    yMin: cy - yRange / 2,
    yMax: cy + yRange / 2,
  }
}

export function defaultGraphView(): GraphView {
  return { xMin: -6.5, xMax: 6.5, yMin: -4, yMax: 4 }
}
