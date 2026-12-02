import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  CursorStyle,
  Element,
  GraphElement,
  GraphView,
  GridStyle,
  Ink,
  Rect,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  StyleState,
  TextElement,
  Theme,
  Tool,
  Viewport,
} from '../engine/types'
import {
  elementBounds,
  hitTestElement,
  normalizeRect,
  scaleElementToBounds,
  selectElementsInRect,
  topElementAt,
  translateElement,
  unionRects,
} from '../engine/geometry'
import { inkColor } from '../engine/colors'
import { renderScene, selectionHandles, type GestureCursor } from '../engine/render'
import { TEXT_LINE_HEIGHT, measureTextBlock } from '../engine/text'
import {
  panBy,
  screenToWorld,
  zoomAt,
} from '../engine/viewport'
import { defaultGraphView, effectiveGraphView, graphPlotRect } from '../engine/graph/plot'
import { createId } from '../lib/ids'
import { subscribeGesture } from '../lib/gestureBus'
import { brushCursor } from '../lib/cursors'
import { useI18n } from '../lib/i18n'

export interface CommitOptions {
  coalesce?: string
  label?: string
}

interface CanvasViewProps {
  elements: Element[]
  view: Viewport
  grid: GridStyle
  theme: Theme
  cursor: CursorStyle
  tool: Tool
  style: StyleState
  selectedIds: string[]
  graphPanelId: string | null
  onViewChange: (view: Viewport) => void
  onSelect: (ids: string[]) => void
  onCommit: (elements: Element[], options?: CommitOptions) => void
  onToolChange: (tool: Tool) => void
  onRequestImage: (point: { x: number; y: number }) => void
  onOpenGraph: (id: string | null) => void
  onEditingChange: (editing: boolean) => void
  onZoomAnnounce: (zoom: number) => void
}

interface EditingState {
  id: string
  value: string
  x: number
  y: number
  w: number
  size: number
  color: Ink
  isNew: boolean
}

type Interaction =
  | { kind: 'pan'; startX: number; startY: number; view: Viewport }
  | { kind: 'stroke'; element: StrokeElement }
  | { kind: 'shape'; start: { x: number; y: number }; shape: ShapeKind }
  | { kind: 'erase'; erased: Set<string>; changed: boolean }
  | { kind: 'marquee'; startX: number; startY: number }
  | { kind: 'move'; start: { x: number; y: number }; originals: Element[]; moved: boolean }
  | { kind: 'resize'; bounds: Rect; originals: Element[]; handle: number; moved: boolean }
  | {
      kind: 'graph-pan'
      graph: GraphElement
      startX: number
      startY: number
      view: GraphView
      plotW: number
      plotH: number
      moved: boolean
    }

const CURSOR_FOR_TOOL: Partial<Record<Tool, string>> = {
  select: 'default',
  hand: 'grab',
  eraser: 'none',
  text: 'text',
  line: 'crosshair',
  arrow: 'crosshair',
  rect: 'crosshair',
  ellipse: 'crosshair',
  graph: 'crosshair',
  image: 'crosshair',
}

function cursorFor(tool: Tool, cursor: CursorStyle): string {
  if (tool === 'pen' || tool === 'highlighter') {
    if (cursor === 'system') return 'default'
    if (cursor === 'brush') return brushCursor()
    return 'crosshair'
  }
  return CURSOR_FOR_TOOL[tool] ?? 'default'
}

export function CanvasView(props: CanvasViewProps) {
  const { t, locale } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const eraserRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const rafRef = useRef(0)
  const propsRef = useRef(props)
  propsRef.current = props

  const [size, setSize] = useState({ width: 0, height: 0 })
  const sizeRef = useRef(size)
  sizeRef.current = size
  const [dpr, setDpr] = useState(() => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1))
  const dprRef = useRef(dpr)
  dprRef.current = dpr

  const interactionRef = useRef<Interaction | null>(null)
  const draftStrokeRef = useRef<StrokeElement | null>(null)
  const draftShapeRef = useRef<ShapeElement | null>(null)
  const previewElsRef = useRef<Element[] | null>(null)
  const marqueeRef = useRef<Rect | null>(null)
  const hoverRef = useRef<{ graphId: string; x: number; y: number } | null>(null)
  const gestureRef = useRef<GestureCursor | null>(null)
  const gestureStrokeRef = useRef<StrokeElement | null>(null)
  const gestureErasedRef = useRef<Set<string>>(new Set())
  const gestureLastEraseRef = useRef(0)
  const erasedRef = useRef<Set<string>>(new Set())
  const spaceRef = useRef(false)
  const lastPenRef = useRef(0)
  const pointerInsideRef = useRef(false)
  const editingRef = useRef<EditingState | null>(null)
  const [editing, setEditing] = useState<EditingState | null>(null)
  editingRef.current = editing
  const [editingVisible, setEditingVisible] = useState(false)

  const drawRef = useRef<() => void>(() => undefined)

  const requestDraw = useCallback(() => {
    if (rafRef.current) return
    let fallback = 0
    const frame = requestAnimationFrame(() => {
      window.clearTimeout(fallback)
      rafRef.current = 0
      drawRef.current()
    })
    rafRef.current = frame
    // Background or occluded windows can pause animation frames. Keep the
    // canvas up to date even then, so it is never left blank.
    fallback = window.setTimeout(() => {
      if (rafRef.current !== frame) return
      cancelAnimationFrame(frame)
      rafRef.current = 0
      drawRef.current()
    }, 80)
  }, [])

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const { width, height } = sizeRef.current
    if (width <= 0 || height <= 0) return
    const ratio = dprRef.current
    const targetW = Math.max(1, Math.round(width * ratio))
    const targetH = Math.max(1, Math.round(height * ratio))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const base = propsRef.current
    let elements = base.elements
    const preview = previewElsRef.current
    if (preview) {
      const map = new Map(preview.map((element) => [element.id, element]))
      elements = elements.map((element) => map.get(element.id) ?? element)
      for (const element of preview) {
        if (!elements.some((item) => item.id === element.id)) elements.push(element)
      }
    }
    if (draftStrokeRef.current) elements = [...elements, draftStrokeRef.current]
    if (draftShapeRef.current) elements = [...elements, draftShapeRef.current]
    if (erasedRef.current.size > 0 || gestureErasedRef.current.size > 0) {
      const erased = new Set([...erasedRef.current, ...gestureErasedRef.current])
      elements = elements.filter((element) => !erased.has(element.id))
    }

    renderScene(ctx, {
      width,
      height,
      dpr: ratio,
      view: base.view,
      theme: base.theme,
      locale,
      grid: base.grid,
      elements,
      selectedIds: base.selectedIds,
      marquee: marqueeRef.current,
      hover: hoverRef.current,
      gesture: gestureRef.current,
      editingTextId: editingRef.current?.id ?? null,
    })
  }, [locale])
  drawRef.current = draw

  // Container size and DPR
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const update = () => {
      const rect = wrapper.getBoundingClientRect()
      setSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      requestDraw()
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(wrapper)
    return () => observer.disconnect()
  }, [requestDraw])

  useEffect(() => {
    const media = window.matchMedia(`(resolution: ${dpr}dppx)`)
    const onChange = () => setDpr(window.devicePixelRatio || 1)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [dpr])

  useEffect(() => {
    const redraw = () => requestDraw()
    document.addEventListener('visibilitychange', redraw)
    window.addEventListener('focus', redraw)
    return () => {
      document.removeEventListener('visibilitychange', redraw)
      window.removeEventListener('focus', redraw)
    }
  }, [requestDraw])

  useEffect(() => {
    requestDraw()
  }, [
    props.elements,
    props.view,
    props.grid,
    props.theme,
    props.selectedIds,
    props.tool,
    props.style,
    editing,
    size.width,
    size.height,
    dpr,
    requestDraw,
  ])

  useEffect(() => {
    if (editingVisible) {
      const textarea = textareaRef.current
      if (textarea) {
        textarea.focus()
        const length = textarea.value.length
        textarea.setSelectionRange(length, length)
        textarea.style.height = 'auto'
        textarea.style.height = `${textarea.scrollHeight}px`
      }
    }
  }, [editingVisible])

  useEffect(() => {
    setEditingVisible(Boolean(editing))
    propsRef.current.onEditingChange(Boolean(editing))
  }, [editing])

  // Cursor
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (spaceRef.current) canvas.style.cursor = 'grab'
    else canvas.style.cursor = cursorFor(props.tool, props.cursor)
    if (props.tool !== 'eraser') {
      if (eraserRef.current) eraserRef.current.style.display = 'none'
    }
  }, [props.tool, props.cursor])

  // Space to pan
  useEffect(() => {
    const canvas = canvasRef.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return
      const active = document.activeElement
      if (active && active !== document.body && active !== canvas) return
      spaceRef.current = true
      if (canvas) canvas.style.cursor = 'grab'
      event.preventDefault()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      spaceRef.current = false
      const target = canvasRef.current
      if (target) target.style.cursor = cursorFor(propsRef.current.tool, propsRef.current.cursor)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  // Escape cancels a live draft before other handlers clear the selection.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!interactionRef.current) return
      cancelInteraction()
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  const showEraser = (sx: number, sy: number) => {
    const element = eraserRef.current
    if (!element) return
    if (propsRef.current.tool !== 'eraser') {
      element.style.display = 'none'
      return
    }
    const diameter = Math.max(8, propsRef.current.style.eraserWidth * propsRef.current.view.zoom)
    element.style.display = 'block'
    element.style.width = `${diameter}px`
    element.style.height = `${diameter}px`
    element.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`
  }

  const pointerPosition = (event: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const worldPosition = (sx: number, sy: number) => screenToWorld(propsRef.current.view, sx, sy)

  const selectedElements = () => {
    const ids = new Set(propsRef.current.selectedIds)
    return propsRef.current.elements.filter((element) => ids.has(element.id))
  }

  const selectionBox = (): Rect | null => {
    const elements = selectedElements()
    let bounds: Rect | null = null
    for (const element of elements) bounds = unionRects(bounds, elementBounds(element))
    return bounds
  }

  const handleAt = (sx: number, sy: number) => {
    if (propsRef.current.selectedIds.length !== 1 || propsRef.current.tool !== 'select') return null
    const bounds = selectionBox()
    if (!bounds) return null
    const { view } = propsRef.current
    const x = bounds.x * view.zoom + view.x
    const y = bounds.y * view.zoom + view.y
    const w = bounds.w * view.zoom
    const h = bounds.h * view.zoom
    if (w < 16 || h < 16) {
      // Still allow corners on tiny elements.
    }
    const handles = selectionHandles(x, y, w, h)
    for (let index = 0; index < handles.length; index += 1) {
      const handle = handles[index]
      if (Math.abs(sx - handle.x) <= 7 && Math.abs(sy - handle.y) <= 7) {
        return { index, cursor: handle.cursor }
      }
    }
    return null
  }

  const graphInPlot = (wx: number, wy: number): GraphElement | null => {
    const elements = propsRef.current.elements
    for (let index = elements.length - 1; index >= 0; index -= 1) {
      const element = elements[index]
      if (element.type !== 'graph') continue
      const plot = graphPlotRect(element)
      if (wx >= plot.x && wx <= plot.x + plot.w && wy >= plot.y && wy <= plot.y + plot.h) {
        return element
      }
    }
    return null
  }

  const updateHover = (sx: number, sy: number) => {
    const base = propsRef.current
    if (base.tool !== 'select' && base.tool !== 'hand') {
      if (hoverRef.current) {
        hoverRef.current = null
        requestDraw()
      }
      return
    }
    const world = worldPosition(sx, sy)
    const graph = graphInPlot(world.x, world.y)
    if (!graph) {
      if (hoverRef.current) {
        hoverRef.current = null
        requestDraw()
      }
      return
    }
    const previous = hoverRef.current
    if (!previous || previous.graphId !== graph.id || previous.x !== world.x || previous.y !== world.y) {
      hoverRef.current = { graphId: graph.id, x: world.x, y: world.y }
      requestDraw()
    }
  }

  const openTextEditor = (element: TextElement | null, point?: { x: number; y: number }) => {
    const base = propsRef.current
    if (element) {
      setEditing({
        id: element.id,
        value: element.text,
        x: element.x,
        y: element.y,
        w: element.w,
        size: element.size,
        color: element.color,
        isNew: false,
      })
    } else {
      const world = point ?? worldPosition(sizeRef.current.width / 2, sizeRef.current.height / 2)
      setEditing({
        id: createId(),
        value: '',
        x: world.x,
        y: world.y,
        w: 360,
        size: base.style.textSize,
        color: base.style.color,
        isNew: true,
      })
    }
    requestDraw()
  }

  const commitEditing = (cancel: boolean) => {
    const state = editingRef.current
    if (!state) return
    editingRef.current = null
    setEditing(null)
    setEditingVisible(false)
    const base = propsRef.current
    if (!cancel) {
      const text = state.value.replace(/[ \t]+$/gm, '').trimEnd()
      if (text.trim().length > 0) {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d')
        let height = state.size * TEXT_LINE_HEIGHT * Math.max(1, text.split('\n').length)
        if (ctx) {
          height = measureTextBlock(ctx, text, state.size, state.w).height
        }
        const element: TextElement = {
          id: state.id,
          type: 'text',
          x: state.x,
          y: state.y,
          w: state.w,
          h: height,
          text,
          size: state.size,
          color: state.color,
        }
        if (state.isNew) {
          base.onCommit([...base.elements, element])
        } else {
          base.onCommit(
            base.elements.map((item) =>
              item.id === state.id && item.type === 'text'
                ? { ...item, text, h: height, w: state.w, size: state.size, color: state.color }
                : item,
            ),
          )
        }
        base.onSelect([state.id])
      } else if (!state.isNew) {
        base.onCommit(base.elements.filter((item) => item.id !== state.id))
        base.onSelect([])
      }
    }
    if (textareaRef.current) textareaRef.current.blur()
    requestDraw()
  }

  const clearDraft = () => {
    draftStrokeRef.current = null
    draftShapeRef.current = null
    previewElsRef.current = null
    marqueeRef.current = null
    erasedRef.current = new Set()
    gestureStrokeRef.current = null
    gestureErasedRef.current = new Set()
  }

  const cancelInteraction = () => {
    interactionRef.current = null
    clearDraft()
    requestDraw()
  }

  const finishInteraction = (commit: boolean) => {
    const interaction = interactionRef.current
    interactionRef.current = null
    const base = propsRef.current
    if (interaction) {
      switch (interaction.kind) {
        case 'stroke': {
          if (commit && interaction.element.points.length > 0) {
            base.onCommit([...base.elements, interaction.element])
          }
          draftStrokeRef.current = null
          break
        }
        case 'shape': {
          const shape = draftShapeRef.current
          if (commit && shape && (Math.abs(shape.w) > 2 || Math.abs(shape.h) > 2)) {
            base.onCommit([...base.elements, shape])
          }
          draftShapeRef.current = null
          break
        }
        case 'erase': {
          if (commit && interaction.changed && interaction.erased.size > 0) {
            const erased = interaction.erased
            base.onCommit(base.elements.filter((element) => !erased.has(element.id)))
          }
          erasedRef.current = new Set()
          break
        }
        case 'marquee': {
          const rect = marqueeRef.current
          if (rect && rect.w > 3 && rect.h > 3) {
            const topLeft = screenToWorld(base.view, rect.x, rect.y)
            const bottomRight = screenToWorld(base.view, rect.x + rect.w, rect.y + rect.h)
            const worldRect = normalizeRect(topLeft.x, topLeft.y, bottomRight.x, bottomRight.y)
            base.onSelect(selectElementsInRect(base.elements, worldRect))
          }
          marqueeRef.current = null
          break
        }
        case 'move': {
          const preview = previewElsRef.current
          if (commit && preview && interaction.moved) base.onCommit(preview)
          previewElsRef.current = null
          break
        }
        case 'resize': {
          const preview = previewElsRef.current
          if (commit && preview && interaction.moved) base.onCommit(preview)
          previewElsRef.current = null
          break
        }
        case 'graph-pan': {
          const preview = previewElsRef.current
          if (commit && preview && interaction.moved) {
            base.onCommit(preview, { coalesce: `graph:${interaction.graph.id}` })
          }
          previewElsRef.current = null
          break
        }
        case 'pan':
          break
      }
    }
    requestDraw()
  }

  const startStroke = (sx: number, sy: number, pressure: number, straight: boolean) => {
    const base = propsRef.current
    const world = worldPosition(sx, sy)
    const tool = base.tool === 'highlighter' ? 'highlighter' : 'pen'
    const element: StrokeElement = {
      id: createId(),
      type: 'stroke',
      points: [{ x: world.x, y: world.y, pressure: pressure > 0 ? pressure : 0.5 }],
      color: base.style.color,
      width: tool === 'highlighter' ? base.style.highlighterWidth : base.style.penWidth,
      tool,
      straight,
    }
    draftStrokeRef.current = element
    interactionRef.current = { kind: 'stroke', element }
    requestDraw()
  }

  const startErase = (sx: number, sy: number) => {
    const base = propsRef.current
    const world = worldPosition(sx, sy)
    const erased = new Set<string>()
    const tolerance = base.style.eraserWidth / 2
    for (const element of base.elements) {
      if (hitTestElement(element, world, tolerance)) erased.add(element.id)
    }
    erasedRef.current = erased
    interactionRef.current = { kind: 'erase', erased, changed: erased.size > 0 }
    requestDraw()
  }

  const startShape = (sx: number, sy: number) => {
    const base = propsRef.current
    const world = worldPosition(sx, sy)
    const shape = base.tool as ShapeKind
    const element: ShapeElement = {
      id: createId(),
      type: 'shape',
      shape,
      x: world.x,
      y: world.y,
      w: 0,
      h: 0,
      color: base.style.color,
      width: base.style.shapeWidth,
      fill: base.style.fill,
    }
    draftShapeRef.current = element
    interactionRef.current = { kind: 'shape', start: world, shape }
    requestDraw()
  }

  const addGraph = (sx: number, sy: number) => {
    const base = propsRef.current
    const world = worldPosition(sx, sy)
    const graph: GraphElement = {
      id: createId(),
      type: 'graph',
      x: world.x - 220,
      y: world.y - 150,
      w: 440,
      h: 340,
      expressions: [
        {
          id: createId(),
          input: 'sin(x)',
          color: 'blue',
          dash: 'solid',
          visible: true,
          width: 2.4,
        },
      ],
      view: defaultGraphView(),
      params: {},
    }
    base.onCommit([...base.elements, graph])
    base.onSelect([graph.id])
    base.onOpenGraph(graph.id)
    base.onToolChange('select')
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    // Ignore secondary fingers so a resting palm or a second touch cannot
    // interrupt the stroke that is already in progress.
    if (event.pointerType === 'touch' && !event.isPrimary) return
    if (pointerInsideRef.current === false) pointerInsideRef.current = true
    if (event.pointerType === 'touch' && performance.now() - lastPenRef.current < 1000) return
    if (event.pointerType === 'pen') lastPenRef.current = performance.now()

    // Many styluses report their eraser end as pen button 5 / buttons bit 32.
    const penEraser =
      event.pointerType === 'pen' && (event.button === 5 || (event.buttons & 32) !== 0)
    if (!penEraser && event.button !== 0 && event.button !== 1) return

    const { x: sx, y: sy } = pointerPosition(event)
    canvas.focus({ preventScroll: true })
    if (editingRef.current) {
      // Focusing the canvas blurs the text editor, which commits it.
    }
    const base = propsRef.current
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic events and some browsers do not allow capture.
    }
    event.preventDefault()

    if (penEraser) {
      startErase(sx, sy)
      return
    }

    if (event.button === 1 || spaceRef.current || base.tool === 'hand') {
      interactionRef.current = { kind: 'pan', startX: sx, startY: sy, view: base.view }
      if (canvas) canvas.style.cursor = 'grabbing'
      return
    }

    if (base.tool === 'pen' || base.tool === 'highlighter') {
      startStroke(sx, sy, event.pressure, event.shiftKey)
      return
    }

    if (base.tool === 'eraser') {
      startErase(sx, sy)
      return
    }

    if (base.tool === 'text') {
      const world = worldPosition(sx, sy)
      const top = topElementAt(base.elements, world, 4 / base.view.zoom)
      if (top && top.type === 'text') {
        base.onSelect([top.id])
        openTextEditor(top)
      } else {
        openTextEditor(null, world)
      }
      return
    }

    if (base.tool === 'graph') {
      addGraph(sx, sy)
      return
    }

    if (base.tool === 'image') {
      base.onRequestImage(worldPosition(sx, sy))
      return
    }

    if (base.tool === 'line' || base.tool === 'arrow' || base.tool === 'rect' || base.tool === 'ellipse') {
      startShape(sx, sy)
      return
    }

    // Select tool
    const handle = handleAt(sx, sy)
    if (handle) {
      const originals = selectedElements()
      const bounds = selectionBox()
      if (bounds && originals.length > 0) {
        interactionRef.current = {
          kind: 'resize',
          bounds,
          originals,
          handle: handle.index,
          moved: false,
        }
        return
      }
    }

    const world = worldPosition(sx, sy)
    const top = topElementAt(base.elements, world, 5 / base.view.zoom)
    if (top) {
      if (top.type === 'graph' && base.selectedIds.includes(top.id)) {
        const plot = graphPlotRect(top)
        const inPlot =
          world.x >= plot.x && world.x <= plot.x + plot.w && world.y >= plot.y && world.y <= plot.y + plot.h
        const inHeader = world.y >= top.y && world.y <= top.y + 34
        if (inPlot && base.graphPanelId === top.id) {
          const view = effectiveGraphView(top.view, plot.w, plot.h)
          interactionRef.current = {
            kind: 'graph-pan',
            graph: top,
            startX: world.x,
            startY: world.y,
            view,
            plotW: plot.w,
            plotH: plot.h,
            moved: false,
          }
          return
        }
        if (!inHeader && !inPlot) {
          // fall through to a normal move
        }
      }

      let ids: string[]
      if (event.shiftKey) {
        if (base.selectedIds.includes(top.id)) {
          ids = base.selectedIds.filter((id) => id !== top.id)
          base.onSelect(ids)
          return
        }
        ids = [...base.selectedIds, top.id]
      } else {
        ids = base.selectedIds.includes(top.id) ? base.selectedIds : [top.id]
      }
      base.onSelect(ids)
      const originals = base.elements.filter((element) => ids.includes(element.id))
      interactionRef.current = { kind: 'move', start: world, originals, moved: false }
      return
    }

    if (!event.shiftKey) base.onSelect([])
    interactionRef.current = { kind: 'marquee', startX: sx, startY: sy }
    marqueeRef.current = { x: sx, y: sy, w: 0, h: 0 }
    requestDraw()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch' && !event.isPrimary) return
    const { x: sx, y: sy } = pointerPosition(event)
    pointerInsideRef.current = true
    if (propsRef.current.tool === 'eraser') showEraser(sx, sy)
    const interaction = interactionRef.current
    if (!interaction) {
      updateHover(sx, sy)
      updateSelectCursor(sx, sy)
      return
    }
    const base = propsRef.current
    if (interaction.kind === 'pan') {
      base.onViewChange({
        ...interaction.view,
        x: interaction.view.x + (sx - interaction.startX),
        y: interaction.view.y + (sy - interaction.startY),
      })
      return
    }

    if (interaction.kind === 'stroke') {
      interaction.element.straight = event.shiftKey
      const native = event.nativeEvent
      const coalesced =
        typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
      const events = coalesced.length > 0 ? coalesced : [native]
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      for (const pointEvent of events) {
        if (interaction.element.points.length >= 4000) break
        const px = pointEvent.clientX - rect.left
        const py = pointEvent.clientY - rect.top
        const world = worldPosition(px, py)
        const previous = interaction.element.points[interaction.element.points.length - 1]
        if (Math.hypot(world.x - previous.x, world.y - previous.y) < 0.2 / base.view.zoom) continue
        interaction.element.points.push({
          x: world.x,
          y: world.y,
          pressure: pointEvent.pressure > 0 ? pointEvent.pressure : 0.5,
        })
      }
      requestDraw()
      return
    }

    if (interaction.kind === 'shape') {
      const world = worldPosition(sx, sy)
      const draft = draftShapeRef.current
      if (!draft) return
      const next = constrainShape(interaction.start, world, interaction.shape, event.shiftKey, event.altKey)
      draft.x = next.x
      draft.y = next.y
      draft.w = next.w
      draft.h = next.h
      requestDraw()
      return
    }

    if (interaction.kind === 'erase') {
      const world = worldPosition(sx, sy)
      const tolerance = base.style.eraserWidth / 2
      let changed = false
      for (const element of base.elements) {
        if (interaction.erased.has(element.id)) continue
        if (hitTestElement(element, world, tolerance)) {
          interaction.erased.add(element.id)
          changed = true
        }
      }
      if (changed) {
        interaction.changed = true
        erasedRef.current = new Set(interaction.erased)
        requestDraw()
      }
      return
    }

    if (interaction.kind === 'marquee') {
      marqueeRef.current = normalizeRect(
        interaction.startX,
        interaction.startY,
        sx,
        sy,
      )
      requestDraw()
      return
    }

    if (interaction.kind === 'move') {
      const world = worldPosition(sx, sy)
      const dx = world.x - interaction.start.x
      const dy = world.y - interaction.start.y
      if (Math.hypot(dx, dy) * base.view.zoom < 1) return
      interaction.moved = true
      previewElsRef.current = interaction.originals.map((element) => translateElement(element, dx, dy))
      requestDraw()
      return
    }

    if (interaction.kind === 'resize') {
      const world = worldPosition(sx, sy)
      const bounds = resizeBounds(interaction.bounds, interaction.handle, world, event.shiftKey)
      interaction.moved = true
      previewElsRef.current = interaction.originals.map((element) =>
        scaleElementToBounds(element, interaction.bounds, bounds),
      )
      requestDraw()
      return
    }

    if (interaction.kind === 'graph-pan') {
      const world = worldPosition(sx, sy)
      const dx = world.x - interaction.startX
      const dy = world.y - interaction.startY
      if (Math.hypot(dx, dy) * base.view.zoom < 1) return
      interaction.moved = true
      const xRange = interaction.view.xMax - interaction.view.xMin
      const yRange = interaction.view.yMax - interaction.view.yMin
      const shiftX = -(dx / interaction.plotW) * xRange
      const shiftY = (dy / interaction.plotH) * yRange
      const nextView: GraphView = {
        xMin: interaction.view.xMin + shiftX,
        xMax: interaction.view.xMax + shiftX,
        yMin: interaction.view.yMin + shiftY,
        yMax: interaction.view.yMax + shiftY,
      }
      previewElsRef.current = [{ ...interaction.graph, view: nextView }]
      requestDraw()
    }
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch' && !event.isPrimary) return
    const canvas = canvasRef.current
    const interaction = interactionRef.current
    if (interaction?.kind === 'stroke') interaction.element.straight = event.shiftKey
    try {
      if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore capture errors from synthetic pointers.
    }
    if (canvas && spaceRef.current) canvas.style.cursor = 'grab'
    finishInteraction(true)
  }

  const onPointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch' && !event.isPrimary) return
    finishInteraction(true)
  }

  const onDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const base = propsRef.current
    if (base.tool !== 'select' && base.tool !== 'hand' && base.tool !== 'text') return
    const { x: sx, y: sy } = pointerPosition(event)
    const world = worldPosition(sx, sy)
    const top = topElementAt(base.elements, world, 6 / base.view.zoom)
    if (!top) return
    if (top.type === 'text') {
      base.onSelect([top.id])
      openTextEditor(top)
    } else if (top.type === 'graph') {
      base.onSelect([top.id])
      base.onOpenGraph(top.id)
    }
  }

  const updateSelectCursor = (sx: number, sy: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const base = propsRef.current
    if (spaceRef.current) {
      canvas.style.cursor = 'grab'
      return
    }
    if (base.tool !== 'select') {
      canvas.style.cursor = cursorFor(base.tool, base.cursor)
      return
    }
    const handle = handleAt(sx, sy)
    if (handle) {
      canvas.style.cursor = handle.cursor
      return
    }
    const world = worldPosition(sx, sy)
    const top = topElementAt(base.elements, world, 5 / base.view.zoom)
    if (top) {
      if (top.type === 'graph' && base.selectedIds.includes(top.id) && base.graphPanelId === top.id) {
        const plot = graphPlotRect(top)
        if (world.x >= plot.x && world.x <= plot.x + plot.w && world.y >= plot.y && world.y <= plot.y + plot.h) {
          canvas.style.cursor = 'grabbing'
          return
        }
      }
      canvas.style.cursor = 'move'
      return
    }
    canvas.style.cursor = 'default'
  }

  // Wheel: pan, zoom, graph zoom
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const base = propsRef.current
      const rect = canvas.getBoundingClientRect()
      const sx = event.clientX - rect.left
      const sy = event.clientY - rect.top
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.0016)
        const next = zoomAt(base.view, sx, sy, base.view.zoom * factor)
        base.onViewChange(next)
        base.onZoomAnnounce(next.zoom)
        return
      }
      const world = screenToWorld(base.view, sx, sy)
      const graph = graphInPlot(world.x, world.y)
      if (graph && base.graphPanelId === graph.id) {
        const plot = graphPlotRect(graph)
        const view = effectiveGraphView(graph.view, plot.w, plot.h)
        const localX = world.x - plot.x
        const localY = world.y - plot.y
        const dataX = view.xMin + (localX / plot.w) * (view.xMax - view.xMin)
        const dataY = view.yMax - (localY / plot.h) * (view.yMax - view.yMin)
        const factor = Math.exp(-event.deltaY * 0.0018)
        const xRange = Math.min(1e9, Math.max(1e-6, (view.xMax - view.xMin) / factor))
        const yRange = (xRange * plot.h) / plot.w
        const centerY = dataY + (localY / plot.h - 0.5) * yRange
        const nextView: GraphView = {
          xMin: dataX - (localX / plot.w) * xRange,
          xMax: dataX + (1 - localX / plot.w) * xRange,
          yMin: centerY - yRange / 2,
          yMax: centerY + yRange / 2,
        }
        const nextGraph: GraphElement = { ...graph, view: nextView }
        base.onCommit(
          base.elements.map((element) => (element.id === graph.id ? nextGraph : element)),
          { coalesce: `graph:${graph.id}` },
        )
        return
      }
      const horizontal = event.shiftKey && event.deltaX === 0
      const dx = horizontal ? -event.deltaY : -event.deltaX
      const dy = horizontal ? 0 : -event.deltaY
      base.onViewChange(panBy(base.view, dx, dy))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [])

  // Hand control input
  useEffect(() => {
    return subscribeGesture((event) => {
      const base = propsRef.current
      const { width, height } = sizeRef.current
      if (width <= 0 || height <= 0) return
      const typing =
        editingRef.current !== null ||
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLSelectElement ||
        (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable)

      if (event.state === 'idle') {
        if (gestureStrokeRef.current) {
          const stroke = gestureStrokeRef.current
          gestureStrokeRef.current = null
          if (stroke.points.length > 0) base.onCommit([...base.elements, stroke])
        }
        if (gestureErasedRef.current.size > 0) {
          const erased = gestureErasedRef.current
          gestureErasedRef.current = new Set()
          base.onCommit(base.elements.filter((element) => !erased.has(element.id)))
        }
        gestureRef.current = null
        requestDraw()
        return
      }

      if (!event.pointer) {
        gestureRef.current = null
        requestDraw()
        return
      }

      const sx = (0.08 + event.pointer.x * 0.84) * width
      const sy = (0.12 + event.pointer.y * 0.76) * height
      gestureRef.current = { x: sx, y: sy, state: event.state }

      if (event.state === 'draw') {
        if (typing) {
          requestDraw()
          return
        }
        const world = screenToWorld(base.view, sx, sy)
        if (!gestureStrokeRef.current) {
          const stroke: StrokeElement = {
            id: createId(),
            type: 'stroke',
            points: [{ x: world.x, y: world.y, pressure: 0.5 }],
            color: base.style.color,
            width: base.style.penWidth,
            tool: 'pen',
          }
          gestureStrokeRef.current = stroke
        } else {
          const previous = gestureStrokeRef.current.points[gestureStrokeRef.current.points.length - 1]
          if (Math.hypot(world.x - previous.x, world.y - previous.y) > 0.6 / base.view.zoom) {
            gestureStrokeRef.current.points.push({ x: world.x, y: world.y, pressure: 0.55 })
            if (gestureStrokeRef.current.points.length > 4000) {
              gestureStrokeRef.current.points.splice(0, 1000)
            }
          }
        }
        requestDraw()
        return
      }

      if (gestureStrokeRef.current) {
        const stroke = gestureStrokeRef.current
        gestureStrokeRef.current = null
        if (stroke.points.length > 0) base.onCommit([...base.elements, stroke])
      }

      if (event.state === 'erase') {
        if (typing) {
          requestDraw()
          return
        }
        const now = performance.now()
        if (now - gestureLastEraseRef.current > 45) {
          gestureLastEraseRef.current = now
          const world = screenToWorld(base.view, sx, sy)
          let changed = false
          for (const element of base.elements) {
            if (gestureErasedRef.current.has(element.id)) continue
            if (hitTestElement(element, world, 18 / base.view.zoom)) {
              gestureErasedRef.current.add(element.id)
              changed = true
            }
          }
          if (changed) requestDraw()
        }
        return
      }

      if (gestureErasedRef.current.size > 0) {
        const erased = gestureErasedRef.current
        gestureErasedRef.current = new Set()
        base.onCommit(base.elements.filter((element) => !erased.has(element.id)))
      }
      requestDraw()
    })
  }, [requestDraw])

  // Keep the eraser ring positioned after zoom or style changes.
  useEffect(() => {
    if (props.tool !== 'eraser' || !pointerInsideRef.current) {
      if (eraserRef.current) eraserRef.current.style.display = 'none'
    }
  }, [props.tool, props.style.eraserWidth, props.view.zoom])

  return (
    <div className="canvas-view" ref={wrapperRef}>
      <canvas
        ref={canvasRef}
        id="board-canvas"
        className="canvas-surface"
        tabIndex={0}
        aria-label={t('editor.canvasLabel')}
        aria-describedby="canvas-shortcut-hint"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => {
          pointerInsideRef.current = false
          if (eraserRef.current) eraserRef.current.style.display = 'none'
          hoverRef.current = null
          requestDraw()
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div ref={eraserRef} className="eraser-cursor" aria-hidden="true" />
      <span id="canvas-shortcut-hint" className="sr-only">
        {t('editor.canvasHint')}
      </span>

      {editing ? (
        <textarea
          ref={textareaRef}
          className="text-editor"
          style={{
            left: `${editing.x * props.view.zoom + props.view.x}px`,
            top: `${editing.y * props.view.zoom + props.view.y}px`,
            width: `${Math.max(120, editing.w * props.view.zoom)}px`,
            fontSize: `${Math.max(11, editing.size * props.view.zoom)}px`,
            lineHeight: TEXT_LINE_HEIGHT,
            color: inkColor(props.theme, editing.color),
          }}
          value={editing.value}
          placeholder={t('text.placeholder')}
          aria-label={t('text.edit')}
          spellCheck={false}
          onChange={(event) => {
            const value = event.target.value
            const target = event.target
            setEditing((current) => (current ? { ...current, value } : current))
            if (editingRef.current) editingRef.current = { ...editingRef.current, value }
            target.style.height = 'auto'
            target.style.height = `${target.scrollHeight}px`
          }}
          onBlur={() => commitEditing(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              commitEditing(true)
            } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              commitEditing(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}

function constrainShape(
  start: { x: number; y: number },
  current: { x: number; y: number },
  shape: ShapeKind,
  shift: boolean,
  alt: boolean,
): { x: number; y: number; w: number; h: number } {
  let dx = current.x - start.x
  let dy = current.y - start.y
  if ((shape === 'line' || shape === 'arrow') && shift) {
    const length = Math.hypot(dx, dy)
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    dx = Math.cos(angle) * length
    dy = Math.sin(angle) * length
  }
  if ((shape === 'rect' || shape === 'ellipse') && shift) {
    const size = Math.max(Math.abs(dx), Math.abs(dy))
    dx = (dx < 0 ? -1 : 1) * size
    dy = (dy < 0 ? -1 : 1) * size
  }
  if ((shape === 'rect' || shape === 'ellipse') && alt) {
    return { x: start.x - dx, y: start.y - dy, w: dx * 2, h: dy * 2 }
  }
  return { x: start.x, y: start.y, w: dx, h: dy }
}

function resizeBounds(bounds: Rect, handle: number, point: { x: number; y: number }, keepAspect: boolean): Rect {
  let x1 = bounds.x
  let y1 = bounds.y
  let x2 = bounds.x + bounds.w
  let y2 = bounds.y + bounds.h
  const west = handle === 0 || handle === 6 || handle === 7
  const east = handle === 2 || handle === 3 || handle === 4
  const north = handle === 0 || handle === 1 || handle === 2
  const south = handle === 4 || handle === 5 || handle === 6
  if (west) x1 = point.x
  if (east) x2 = point.x
  if (north) y1 = point.y
  if (south) y2 = point.y

  const minSize = 8
  if (x2 - x1 < minSize) {
    if (west) x1 = x2 - minSize
    else x2 = x1 + minSize
  }
  if (y2 - y1 < minSize) {
    if (north) y1 = y2 - minSize
    else y2 = y1 + minSize
  }

  let rect = normalizeRect(x1, y1, x2, y2)

  if (keepAspect && bounds.w > 0 && bounds.h > 0) {
    const aspect = bounds.w / bounds.h
    const anchorX = west ? rect.x + rect.w : rect.x
    const anchorY = north ? rect.y + rect.h : rect.y
    let width = rect.w
    let height = rect.h
    if (width / height > aspect) height = width / aspect
    else width = height * aspect
    rect = {
      x: west ? anchorX - width : anchorX,
      y: north ? anchorY - height : anchorY,
      w: width,
      h: height,
    }
  }
  return rect
}
