import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import type {
  Board,
  BoardMeta,
  CursorStyle,
  Element,
  FikrBridge,
  GraphElement,
  GridStyle,
  ImageElement,
  StyleState,
  Theme,
  Tool,
  Viewport,
} from '../engine/types'
import { DEFAULT_STYLE } from '../engine/types'
import { boundsOfElements, translateElement } from '../engine/geometry'
import { boardPng, boardThumbnail } from '../engine/export'
import {
  fitBounds,
  screenToWorld,
  zoomAt,
} from '../engine/viewport'
import { getBridge } from '../lib/bridge'
import {
  copyElements,
  duplicateElements,
  pasteElements,
} from '../lib/clipboard'
import { createId } from '../lib/ids'
import {
  isEditableTarget,
  isMod,
  toolFromCode,
} from '../lib/hotkeys'
import { useI18n } from '../lib/i18n'
import { SaveQueue, type SaveStatus } from '../lib/storage'
import { compressImage } from '../lib/images'
import { CanvasView, type CommitOptions } from './CanvasView'
import { Dialog } from './Dialog'
import { GesturePanel } from './GesturePanel'
import { GraphPanel } from './GraphPanel'
import { StyleBar } from './StyleBar'
import { ToolRail } from './ToolRail'
import { TopBar } from './TopBar'
import { useToast } from './Toast'
import { ZoomPill } from './ZoomPill'

const HISTORY_LIMIT = 12_000_000

interface HistoryEntry {
  elements: Element[]
  bytes: number
}

interface DocState {
  elements: Element[]
  past: HistoryEntry[]
  future: HistoryEntry[]
  bytes: number
  coalesceKey: string | null
  coalesceAt: number
}

type DocAction =
  | { type: 'commit'; elements: Element[]; coalesce?: string }
  | { type: 'append'; elements: Element[] }
  | { type: 'undo' }
  | { type: 'redo' }

function approxBytes(elements: Element[]): number {
  try {
    return JSON.stringify(elements).length
  } catch {
    return elements.length * 64
  }
}

function initDoc(elements: Element[]): DocState {
  return {
    elements,
    past: [],
    future: [],
    bytes: 0,
    coalesceKey: null,
    coalesceAt: 0,
  }
}

function pushDoc(state: DocState, elements: Element[], coalesce?: string): DocState {
  if (elements === state.elements) return state
  const now = Date.now()
  const coalescing =
    Boolean(coalesce) &&
    state.coalesceKey === coalesce &&
    now - state.coalesceAt < 1200
  let past = state.past
  let bytes = state.bytes
  if (!coalescing) {
    const entry: HistoryEntry = { elements: state.elements, bytes: approxBytes(state.elements) }
    past = [...state.past, entry]
    bytes += entry.bytes
    while (past.length > 1 && bytes > HISTORY_LIMIT) {
      bytes -= past[0].bytes
      past = past.slice(1)
    }
  }
  return {
    elements,
    past,
    future: [],
    bytes,
    coalesceKey: coalesce ?? null,
    coalesceAt: now,
  }
}

function docReducer(state: DocState, action: DocAction): DocState {
  switch (action.type) {
    case 'commit':
      return pushDoc(state, action.elements, action.coalesce)
    case 'append':
      return pushDoc(state, [...state.elements, ...action.elements])
    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous) return state
      const current: HistoryEntry = {
        elements: state.elements,
        bytes: approxBytes(state.elements),
      }
      return {
        elements: previous.elements,
        past: state.past.slice(0, -1),
        future: [current, ...state.future].slice(0, 80),
        bytes: Math.max(0, state.bytes - previous.bytes),
        coalesceKey: null,
        coalesceAt: 0,
      }
    }
    case 'redo': {
      const next = state.future[0]
      if (!next) return state
      const current: HistoryEntry = {
        elements: state.elements,
        bytes: approxBytes(state.elements),
      }
      return {
        elements: next.elements,
        past: [...state.past, current],
        future: state.future.slice(1),
        bytes: state.bytes + current.bytes,
        coalesceKey: null,
        coalesceAt: 0,
      }
    }
    default:
      return state
  }
}

const WIDTH_STEPS: Partial<Record<Tool, number[]>> = {
  pen: [2, 4, 7, 10],
  highlighter: [12, 18, 28, 40],
  eraser: [12, 22, 40, 64],
  line: [1, 2, 3, 5, 8],
  arrow: [1, 2, 3, 5, 8],
  rect: [1, 2, 3, 5, 8],
  ellipse: [1, 2, 3, 5, 8],
}

function validView(view: Viewport | undefined): Viewport {
  if (
    view &&
    Number.isFinite(view.x) &&
    Number.isFinite(view.y) &&
    Number.isFinite(view.zoom) &&
    view.zoom > 0
  ) {
    return view
  }
  return { x: 0, y: 0, zoom: 1 }
}

interface EditorProps {
  board: Board
  theme: Theme
  cursor: CursorStyle
  onBack: () => void
  onNew: () => void
  onDuplicate: (board: Board) => void
  onDelete: (id: string) => void
  onExport: (board: Board) => void
  onSavedMeta: (meta: BoardMeta) => void
  onOpenSettings: () => void
  onOpenShortcuts: () => void
  onToggleTheme: () => void
}

interface EditorActions {
  undo: () => void
  redo: () => void
  flush: () => Promise<void>
  selectAll: () => void
  copy: () => void
  paste: () => void
  duplicate: () => void
  remove: () => void
  nudge: (dx: number, dy: number) => void
  adjustWidth: (direction: 1 | -1) => void
  order: (direction: 'front' | 'back') => void
  fit: () => void
  resetZoom: () => void
  zoom: (factor: number) => void
  exportPng: () => void
  newBoard: () => void
  back: () => void
  settings: () => void
  shortcuts: () => void
  toggleHand: () => void
  escape: () => void
  setTool: (tool: Tool) => void
}

export function Editor({
  board,
  theme,
  cursor,
  onBack,
  onNew,
  onDuplicate,
  onDelete,
  onExport,
  onSavedMeta,
  onOpenSettings,
  onOpenShortcuts,
  onToggleTheme,
}: EditorProps) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [doc, dispatch] = useReducer(docReducer, board.elements, initDoc)
  const [title, setTitle] = useState(board.title)
  const [view, setView] = useState<Viewport>(() => validView(board.view))
  const [grid, setGrid] = useState<GridStyle>(board.grid)
  const [style, setStyle] = useState<StyleState>({ ...DEFAULT_STYLE })
  const [tool, setTool] = useState<Tool>('pen')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [graphPanelId, setGraphPanelId] = useState<string | null>(null)
  const [handOpen, setHandOpen] = useState(false)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const [announce, setAnnounce] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)

  const mainRef = useRef<HTMLDivElement>(null)
  const aliveRef = useRef(true)
  const themeRef = useRef(theme)
  const localeRef = useRef(locale)
  const tRef = useRef(t)
  const toastRef = useRef(toast)
  const savedMetaRef = useRef(onSavedMeta)
  themeRef.current = theme
  localeRef.current = locale
  tRef.current = t
  toastRef.current = toast
  savedMetaRef.current = onSavedMeta

  const boardRef = useRef<Board>({
    ...board,
    title,
    elements: doc.elements,
    view,
    grid,
  })
  boardRef.current = {
    ...board,
    title,
    elements: doc.elements,
    view,
    grid,
  }

  const queue = useMemo(() => {
    const base = getBridge()
    const proxy: FikrBridge = {
      ...base,
      saveBoard: async (next, thumb) => {
        const meta = await base.saveBoard(next, thumb)
        savedMetaRef.current?.(meta)
        return meta
      },
    }
    return new SaveQueue({
      bridge: proxy,
      thumbnail: (next) =>
        boardThumbnail(next, themeRef.current, localeRef.current).catch(() => undefined),
      onStatus: (status) => {
        if (!aliveRef.current) return
        setSaveStatus(status)
        if (status === 'error') {
          toastRef.current.push(tRef.current('toast.saveFailed'), { tone: 'error' })
        }
      },
    })
  }, [])

  const makeBoard = useCallback(
    (): Board => ({ ...boardRef.current, updatedAt: Date.now() }),
    [],
  )

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      queue.dispose()
    }
  }, [queue])

  useEffect(() => {
    return getBridge().onFlushRequest(() => {
      void queue.flush().finally(() => getBridge().flushDone())
    })
  }, [queue])

  useEffect(() => {
    document.title = `${title || t('board.untitled')} — Fikr`
    return () => {
      document.title = 'Fikr'
    }
  }, [title, t])

  const skipFirstSave = useRef(true)
  useEffect(() => {
    if (skipFirstSave.current) {
      skipFirstSave.current = false
      return
    }
    queue.schedule(makeBoard())
  }, [doc.elements, title, view, grid, queue, makeBoard])

  useEffect(() => {
    if (selectedIds.length === 0) return
    const ids = new Set(doc.elements.map((element) => element.id))
    const next = selectedIds.filter((id) => ids.has(id))
    if (next.length !== selectedIds.length) setSelectedIds(next)
  }, [doc.elements, selectedIds])

  useEffect(() => {
    if (
      graphPanelId &&
      !doc.elements.some((element) => element.id === graphPanelId && element.type === 'graph')
    ) {
      setGraphPanelId(null)
    }
  }, [doc.elements, graphPanelId])

  const selectedElements = useMemo(() => {
    const ids = new Set(selectedIds)
    return doc.elements.filter((element) => ids.has(element.id))
  }, [doc.elements, selectedIds])

  const graphElement = useMemo(
    () =>
      graphPanelId
        ? (doc.elements.find(
            (element): element is GraphElement =>
              element.id === graphPanelId && element.type === 'graph',
          ) ?? null)
        : null,
    [doc.elements, graphPanelId],
  )

  const commit = useCallback((elements: Element[], options?: CommitOptions) => {
    dispatch({ type: 'commit', elements, coalesce: options?.coalesce })
  }, [])

  const flush = useCallback(async () => {
    await queue.flush()
  }, [queue])

  const bringOrder = useCallback(
    (mode: 'front' | 'back') => {
      if (selectedElements.length === 0) return
      const ids = new Set(selectedIds)
      const selected = doc.elements.filter((element) => ids.has(element.id))
      const rest = doc.elements.filter((element) => !ids.has(element.id))
      commit(mode === 'front' ? [...rest, ...selected] : [...selected, ...rest])
    },
    [commit, doc.elements, selectedElements.length, selectedIds],
  )

  const duplicateSelection = useCallback(() => {
    if (selectedElements.length === 0) return
    const clones = duplicateElements(selectedElements)
    commit([...doc.elements, ...clones])
    setSelectedIds(clones.map((element) => element.id))
  }, [commit, doc.elements, selectedElements])

  const returnFocusFromStyleBar = useCallback(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.closest('.style-bar')) {
      const canvas = document.getElementById('board-canvas')
      canvas?.focus({ preventScroll: true })
      // Keep focus on the canvas even if the toolbar is removed in this frame.
      window.setTimeout(() => {
        if (document.activeElement === document.body) canvas?.focus({ preventScroll: true })
      }, 0)
    }
  }, [])

  const deleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return
    returnFocusFromStyleBar()
    const ids = new Set(selectedIds)
    commit(doc.elements.filter((element) => !ids.has(element.id)))
    setSelectedIds([])
    toast.push(t('editor.deleted'))
  }, [commit, doc.elements, returnFocusFromStyleBar, selectedIds, t, toast])

  const copySelection = useCallback(() => {
    if (selectedElements.length === 0) return
    copyElements(selectedElements)
    toast.push(t('editor.copied'))
  }, [selectedElements, t, toast])

  const pasteClipboard = useCallback(() => {
    const pasted = pasteElements()
    if (pasted.length === 0) {
      toast.push(t('editor.nothingToPaste'))
      return
    }
    dispatch({ type: 'append', elements: pasted })
    setSelectedIds(pasted.map((element) => element.id))
    toast.push(t('editor.pasted'))
  }, [t, toast])

  const nudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (selectedIds.length === 0) return
      const ids = new Set(selectedIds)
      const scale = 1 / view.zoom
      commit(
        doc.elements.map((element) =>
          ids.has(element.id) ? translateElement(element, dx * scale, dy * scale) : element,
        ),
      )
    },
    [commit, doc.elements, selectedIds, view.zoom],
  )

  const adjustWidth = useCallback(
    (direction: 1 | -1) => {
      const steps = WIDTH_STEPS[tool]
      if (!steps) return
      const current =
        tool === 'pen'
          ? style.penWidth
          : tool === 'highlighter'
            ? style.highlighterWidth
            : tool === 'eraser'
              ? style.eraserWidth
              : style.shapeWidth
      let index = 0
      for (let cursor = 0; cursor < steps.length; cursor += 1) {
        if (Math.abs(steps[cursor] - current) < Math.abs(steps[index] - current)) index = cursor
      }
      const next = steps[Math.min(steps.length - 1, Math.max(0, index + direction))]
      if (tool === 'pen') setStyle((value) => ({ ...value, penWidth: next }))
      else if (tool === 'highlighter') setStyle((value) => ({ ...value, highlighterWidth: next }))
      else if (tool === 'eraser') setStyle((value) => ({ ...value, eraserWidth: next }))
      else setStyle((value) => ({ ...value, shapeWidth: next }))
    },
    [style, tool],
  )

  const applyZoom = useCallback(
    (factor: number) => {
      const rect = mainRef.current?.getBoundingClientRect()
      if (!rect) return
      const next = zoomAt(view, rect.width / 2, rect.height / 2, view.zoom * factor)
      setView(next)
      setAnnounce(t('editor.zoomAnnounce', { percent: Math.round(next.zoom * 100) }))
    },
    [t, view],
  )

  const resetZoom = useCallback(() => {
    const rect = mainRef.current?.getBoundingClientRect()
    if (!rect) return
    const center = screenToWorld(view, rect.width / 2, rect.height / 2)
    setView({
      zoom: 1,
      x: rect.width / 2 - center.x,
      y: rect.height / 2 - center.y,
    })
    setAnnounce(t('editor.zoomAnnounce', { percent: 100 }))
  }, [t, view])

  const fitContent = useCallback(() => {
    const rect = mainRef.current?.getBoundingClientRect()
    if (!rect) return
    const bounds = boundsOfElements(doc.elements)
    if (!bounds) {
      resetZoom()
      return
    }
    const next = fitBounds(bounds, rect.width, rect.height, 84, 1)
    setView(next)
    setAnnounce(t('editor.zoomAnnounce', { percent: Math.round(next.zoom * 100) }))
  }, [doc.elements, resetZoom, t])

  const exportPng = useCallback(async () => {
    try {
      const current = makeBoard()
      const data = await boardPng(current, themeRef.current, localeRef.current)
      const saved = await getBridge().savePng(data, current.title || t('board.untitled'))
      if (saved) toast.push(t('editor.exported'), { tone: 'success' })
    } catch {
      toast.push(t('editor.exportFailed'), { tone: 'error' })
    }
  }, [makeBoard, t, toast])

  const goBack = useCallback(async () => {
    await flush()
    onBack()
  }, [flush, onBack])

  const createNew = useCallback(async () => {
    await flush()
    onNew()
  }, [flush, onNew])

  const duplicateBoard = useCallback(async () => {
    await flush()
    onDuplicate(makeBoard())
  }, [flush, makeBoard, onDuplicate])

  const confirmDelete = useCallback(() => {
    setDeleteOpen(false)
    queue.dispose()
    onDelete(board.id)
  }, [board.id, onDelete, queue])

  const openGraph = useCallback((id: string | null) => {
    setGraphPanelId(id)
    if (id) setHandOpen(false)
  }, [])

  const addImage = useCallback(
    async (point: { x: number; y: number }) => {
      try {
        const payload = await getBridge().openImage()
        if (!payload) return
        if (payload.dataUrl.length > 36_000_000) {
          toast.push(t('toast.imageTooLarge'), { tone: 'error' })
          return
        }
        const compressed = await compressImage(payload.dataUrl)
        const src = await getBridge().saveImage(compressed.dataUrl, compressed.extension)
        const longest = Math.max(compressed.width, compressed.height, 1)
        const scale = Math.min(1, 460 / longest)
        const width = Math.max(80, compressed.width * scale)
        const height = Math.max(60, compressed.height * scale)
        const image: ImageElement = {
          id: createId(),
          type: 'image',
          x: point.x - width / 2,
          y: point.y - height / 2,
          w: width,
          h: height,
          src,
          name: payload.name,
        }
        dispatch({ type: 'append', elements: [image] })
        setSelectedIds([image.id])
        setTool('select')
      } catch {
        toast.push(t('toast.imageFailed'), { tone: 'error' })
      }
    },
    [t, toast],
  )

  const toggleHand = useCallback(() => {
    setHandOpen((open) => {
      const next = !open
      if (next) setGraphPanelId(null)
      return next
    })
  }, [])

  const clearOrClose = useCallback(() => {
    if (selectedIds.length > 0) {
      returnFocusFromStyleBar()
      setSelectedIds([])
      return
    }
    if (graphPanelId) {
      setGraphPanelId(null)
      return
    }
    if (handOpen) setHandOpen(false)
  }, [graphPanelId, handOpen, returnFocusFromStyleBar, selectedIds.length])

  const actionsRef = useRef<EditorActions | null>(null)
  actionsRef.current = {
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    flush,
    selectAll: () => setSelectedIds(doc.elements.map((element) => element.id)),
    copy: copySelection,
    paste: pasteClipboard,
    duplicate: duplicateSelection,
    remove: deleteSelection,
    nudge: nudgeSelection,
    adjustWidth,
    order: bringOrder,
    fit: fitContent,
    resetZoom,
    zoom: applyZoom,
    exportPng: () => void exportPng(),
    newBoard: () => void createNew(),
    back: () => void goBack(),
    settings: onOpenSettings,
    shortcuts: onOpenShortcuts,
    toggleHand,
    escape: clearOrClose,
    setTool,
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const actions = actionsRef.current
      if (!actions) return
      const mod = isMod(event)
      if (isEditableTarget(event.target)) {
        if (mod && event.code === 'KeyS') {
          event.preventDefault()
          void actions.flush()
        }
        return
      }
      if (event.defaultPrevented) return

      if (event.code === 'Escape') {
        event.preventDefault()
        actions.escape()
        return
      }

      if (mod) {
        switch (event.code) {
          case 'KeyZ':
            event.preventDefault()
            if (event.shiftKey) actions.redo()
            else actions.undo()
            return
          case 'KeyY':
            event.preventDefault()
            actions.redo()
            return
          case 'KeyA':
            event.preventDefault()
            actions.selectAll()
            return
          case 'KeyC':
            event.preventDefault()
            actions.copy()
            return
          case 'KeyV':
            event.preventDefault()
            actions.paste()
            return
          case 'KeyD':
            event.preventDefault()
            actions.duplicate()
            return
          case 'KeyS':
            event.preventDefault()
            void actions.flush()
            return
          case 'KeyN':
            event.preventDefault()
            actions.newBoard()
            return
          case 'KeyO':
            event.preventDefault()
            actions.back()
            return
          case 'Digit0':
            event.preventDefault()
            actions.resetZoom()
            return
          case 'Equal':
          case 'NumpadAdd':
            event.preventDefault()
            actions.zoom(1.25)
            return
          case 'Minus':
          case 'NumpadSubtract':
            event.preventDefault()
            actions.zoom(0.8)
            return
          case 'Comma':
            event.preventDefault()
            actions.settings()
            return
          case 'KeyE':
            if (event.shiftKey) {
              event.preventDefault()
              actions.exportPng()
            }
            return
          case 'KeyH':
            if (event.shiftKey) {
              event.preventDefault()
              actions.toggleHand()
            }
            return
          default:
            return
        }
      }

      if (event.altKey && (event.code === 'BracketLeft' || event.code === 'BracketRight')) {
        event.preventDefault()
        actions.order(event.code === 'BracketRight' ? 'front' : 'back')
        return
      }

      if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
        event.preventDefault()
        actions.adjustWidth(event.code === 'BracketRight' ? 1 : -1)
        return
      }

      if (event.shiftKey && event.code === 'Digit1') {
        event.preventDefault()
        actions.fit()
        return
      }

      if (event.key === '?' || (event.code === 'Slash' && event.shiftKey)) {
        event.preventDefault()
        actions.shortcuts()
        return
      }

      if (event.code === 'Delete' || event.code === 'Backspace') {
        event.preventDefault()
        actions.remove()
        return
      }

      if (event.code.startsWith('Arrow')) {
        const amount = event.shiftKey ? 10 : 1
        const delta =
          event.code === 'ArrowLeft'
            ? [-amount, 0]
            : event.code === 'ArrowRight'
              ? [amount, 0]
              : event.code === 'ArrowUp'
                ? [0, -amount]
                : [0, amount]
        event.preventDefault()
        actions.nudge(delta[0], delta[1])
        return
      }

      if (!event.shiftKey && !event.altKey) {
        const nextTool = toolFromCode(event.code)
        if (nextTool) {
          event.preventDefault()
          actions.setTool(nextTool)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const updateGraph = useCallback(
    (graph: GraphElement) => {
      commit(
        doc.elements.map((element) => (element.id === graph.id ? graph : element)),
        { coalesce: `graph:${graph.id}` },
      )
    },
    [commit, doc.elements],
  )

  const cycleGrid = useCallback(() => {
    setGrid((value) => (value === 'grid' ? 'dots' : value === 'dots' ? 'plain' : 'grid'))
  }, [])

  return (
    <div className={`editor ${graphElement || handOpen ? 'has-dock' : ''}`}>
      <TopBar
        title={title}
        theme={theme}
        grid={grid}
        saveStatus={saveStatus}
        canUndo={doc.past.length > 0}
        canRedo={doc.future.length > 0}
        handOpen={handOpen}
        onBack={() => void goBack()}
        onTitleChange={setTitle}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onToggleTheme={onToggleTheme}
        onCycleGrid={cycleGrid}
        onToggleHand={toggleHand}
        onShortcuts={onOpenShortcuts}
        onSettings={onOpenSettings}
        onExport={() => void exportPng()}
        onDuplicate={() => void duplicateBoard()}
        onDelete={() => setDeleteOpen(true)}
        onRetrySave={() => queue.retry()}
      />

      <div className="editor-body">
        <div className="editor-main" ref={mainRef}>
          <CanvasView
            elements={doc.elements}
            view={view}
            grid={grid}
            theme={theme}
            cursor={cursor}
            tool={tool}
            style={style}
            selectedIds={selectedIds}
            graphPanelId={graphPanelId}
            onViewChange={setView}
            onSelect={setSelectedIds}
            onCommit={commit}
            onToolChange={setTool}
            onRequestImage={(point) => void addImage(point)}
            onOpenGraph={openGraph}
            onEditingChange={() => undefined}
            onZoomAnnounce={(zoom) =>
              setAnnounce(t('editor.zoomAnnounce', { percent: Math.round(zoom * 100) }))
            }
          />
          <ToolRail tool={tool} onToolChange={setTool} />
          <StyleBar
            tool={tool}
            style={style}
            theme={theme}
            selectionCount={selectedIds.length}
            onStyleChange={(patch) => setStyle((value) => ({ ...value, ...patch }))}
            onDuplicate={duplicateSelection}
            onDelete={deleteSelection}
            onFront={() => bringOrder('front')}
            onBack={() => bringOrder('back')}
          />
          <ZoomPill
            view={view}
            onZoomIn={() => applyZoom(1.25)}
            onZoomOut={() => applyZoom(0.8)}
            onReset={resetZoom}
            onFit={fitContent}
          />
          <span className="sr-only" role="status" aria-live="polite">
            {announce}
          </span>
        </div>

        {graphElement ? (
          <GraphPanel
            key={graphElement.id}
            graph={graphElement}
            theme={theme}
            onUpdate={updateGraph}
            onClose={() => setGraphPanelId(null)}
          />
        ) : null}

        {handOpen ? <GesturePanel onClose={() => setHandOpen(false)} /> : null}
      </div>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('home.deleteTitle', { title })}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-danger" onClick={confirmDelete}>
              {t('home.deleteConfirm')}
            </button>
          </>
        }
      >
        <p className="dialog-text">{t('home.deleteBody')}</p>
      </Dialog>
    </div>
  )
}
