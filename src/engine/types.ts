export type Theme = 'light' | 'dark'
export type Locale = 'en' | 'ru'
export type GridStyle = 'grid' | 'dots' | 'plain'
export type CursorStyle = 'system' | 'crosshair' | 'brush'
export type CameraSource = 'webcam' | 'android' | 'ios'

export type Ink =
  | 'ink'
  | 'blue'
  | 'red'
  | 'green'
  | 'orange'
  | 'purple'
  | 'pink'
  | 'teal'

export const INKS: Ink[] = ['ink', 'blue', 'red', 'green', 'orange', 'purple', 'pink', 'teal']

export type Tool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'graph'
  | 'image'

export type StrokeTool = 'pen' | 'highlighter'
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse'
export type Dash = 'solid' | 'dashed' | 'dotted'

export interface Point {
  x: number
  y: number
  pressure: number
}

interface BaseElement {
  id: string
  type: string
}

export interface StrokeElement extends BaseElement {
  type: 'stroke'
  points: Point[]
  color: Ink
  width: number
  tool: StrokeTool
  straight?: boolean
}

export interface ShapeElement extends BaseElement {
  type: 'shape'
  shape: ShapeKind
  x: number
  y: number
  w: number
  h: number
  color: Ink
  width: number
  fill: boolean
}

export interface TextElement extends BaseElement {
  type: 'text'
  x: number
  y: number
  w: number
  h: number
  text: string
  size: number
  color: Ink
}

export interface ImageElement extends BaseElement {
  type: 'image'
  x: number
  y: number
  w: number
  h: number
  src: string
  name?: string
}

export interface GraphExpression {
  id: string
  input: string
  color: Ink
  dash: Dash
  visible: boolean
  width: number
}

export interface GraphView {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface GraphElement extends BaseElement {
  type: 'graph'
  x: number
  y: number
  w: number
  h: number
  expressions: GraphExpression[]
  view: GraphView
  params: Record<string, number>
}

export type Element = StrokeElement | ShapeElement | TextElement | ImageElement | GraphElement

export interface Viewport {
  x: number
  y: number
  zoom: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Board {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  elements: Element[]
  view: Viewport
  grid: GridStyle
  version: 1
}

export interface BoardMeta {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  grid: GridStyle
  thumb?: string
  snippet?: string
}

export interface BoardListResult {
  boards: BoardMeta[]
  errors: { file: string; message: string }[]
}

export interface Settings {
  theme: Theme
  locale: Locale
  grid: GridStyle
  cursor: CursorStyle
  seeded: boolean
}

export interface CameraPrefs {
  source: CameraSource
  androidUrl: string
  iosUrl: string
  previewVisible: boolean
}

export const DEFAULT_CAMERA: CameraPrefs = {
  source: 'webcam',
  androidUrl: '',
  iosUrl: '',
  previewVisible: true,
}

export interface StyleState {
  color: Ink
  penWidth: number
  highlighterWidth: number
  shapeWidth: number
  eraserWidth: number
  textSize: number
  fill: boolean
}

export interface ImagePayload {
  dataUrl: string
  name: string
  width: number
  height: number
}

export interface FikrBridge {
  platform: 'win32' | 'darwin' | 'linux' | 'web'
  isDesktop: boolean
  listBoards(): Promise<BoardListResult>
  getBoard(id: string): Promise<Board | null>
  saveBoard(board: Board, thumb?: string): Promise<BoardMeta>
  deleteBoard(id: string): Promise<void>
  openImage(): Promise<ImagePayload | null>
  saveImage(dataUrl: string, extension: string): Promise<string>
  savePng(dataUrl: string, suggestedName: string): Promise<boolean>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<void>
  setTitleBarTheme(theme: Theme): void
  revealFile(file: string): void
  onFlushRequest(callback: () => void): () => void
  flushDone(): void
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  locale: 'en',
  grid: 'grid',
  cursor: 'crosshair',
  seeded: false,
}

export const DEFAULT_STYLE: StyleState = {
  color: 'ink',
  penWidth: 4,
  highlighterWidth: 18,
  shapeWidth: 3,
  eraserWidth: 22,
  textSize: 28,
  fill: false,
}
