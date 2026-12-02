import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } from 'electron'
import { createHash } from 'node:crypto'
import { promises as fs, readFileSync } from 'node:fs'
import path from 'node:path'
import type {
  Board,
  BoardListResult,
  BoardMeta,
  Settings,
  Theme,
} from '../src/engine/types'

const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  locale: 'en',
  grid: 'grid',
  cursor: 'crosshair',
  seeded: false,
}
const DEV_URL = process.env.VITE_DEV_SERVER_URL
const DIST = path.join(__dirname, '..', 'dist')
const PRELOAD = path.join(__dirname, 'preload.cjs')
const APP_ORIGIN = 'app://bundle'

let mainWindow: BrowserWindow | null = null
let allowClose = false
let closeRequested = false

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

app.setAppUserModelId('app.fikr.desktop')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

function userPath(...parts: string[]): string {
  return path.join(app.getPath('userData'), ...parts)
}

function settingsPath(): string {
  return userPath('settings.json')
}

function boardsDir(): string {
  return userPath('boards')
}

function imagesDir(): string {
  return userPath('images')
}

function indexPath(): string {
  return userPath('index.json')
}

function boardPath(id: string): string {
  return path.join(boardsDir(), `${id}.json`)
}

function safeId(id: string): boolean {
  return /^[A-Za-z0-9-]{8,80}$/.test(id)
}

function readSettingsSync(): Settings {
  try {
    const raw = JSON.parse(readFileSync(settingsPath(), 'utf8')) as Partial<Settings>
    return {
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      locale: raw.locale === 'ru' ? 'ru' : 'en',
      grid: raw.grid === 'dots' || raw.grid === 'plain' ? raw.grid : 'grid',
      cursor: raw.cursor === 'system' || raw.cursor === 'brush' ? raw.cursor : 'crosshair',
      seeded: Boolean(raw.seeded),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

async function writeAtomic(file: string, data: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  await fs.writeFile(temp, data, 'utf8')
  let lastError: unknown = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await fs.rename(temp, file)
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)))
    }
  }
  await fs.rm(temp, { force: true }).catch(() => undefined)
  throw lastError instanceof Error ? lastError : new Error('Could not write file')
}

interface IndexFile {
  version: 1
  boards: BoardMeta[]
}

let indexLock: Promise<unknown> = Promise.resolve()

function withIndexLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = indexLock.then(fn, fn)
  indexLock = next.catch(() => undefined)
  return next
}

async function readIndexUnsafe(): Promise<{ index: IndexFile; errors: { file: string; message: string }[] }> {
  try {
    const raw = JSON.parse(await fs.readFile(indexPath(), 'utf8')) as Partial<IndexFile>
    if (!raw || !Array.isArray(raw.boards)) throw new Error('Invalid index')
    return {
      index: {
        version: 1,
        boards: raw.boards.filter(
          (meta): meta is BoardMeta =>
            Boolean(meta) &&
            typeof meta.id === 'string' &&
            safeId(meta.id) &&
            typeof meta.title === 'string',
        ),
      },
      errors: [],
    }
  } catch {
    return rebuildIndex()
  }
}

async function rebuildIndex(): Promise<{
  index: IndexFile
  errors: { file: string; message: string }[]
}> {
  const errors: { file: string; message: string }[] = []
  const boards: BoardMeta[] = []
  try {
    const files = await fs.readdir(boardsDir())
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const full = path.join(boardsDir(), file)
      try {
        const board = JSON.parse(await fs.readFile(full, 'utf8')) as Board
        if (board.version !== 1 || !safeId(board.id) || !Array.isArray(board.elements)) {
          errors.push({ file: full, message: 'Unsupported board format' })
          continue
        }
        boards.push({
          id: board.id,
          title: board.title || 'Untitled board',
          createdAt: board.createdAt,
          updatedAt: board.updatedAt,
          grid: board.grid,
          snippet: snippetFor(board),
        })
      } catch (error) {
        errors.push({ file: full, message: error instanceof Error ? error.message : 'Invalid JSON' })
      }
    }
  } catch {
    // The directory does not exist yet.
  }
  const index: IndexFile = { version: 1, boards }
  await writeAtomic(indexPath(), JSON.stringify(index)).catch(() => undefined)
  return { index, errors }
}

async function mutateIndex<T>(fn: (index: IndexFile) => T | Promise<T>): Promise<T> {
  return withIndexLock(async () => {
    const { index } = await readIndexUnsafe()
    const result = await fn(index)
    index.boards.sort((a, b) => b.updatedAt - a.updatedAt)
    await writeAtomic(indexPath(), JSON.stringify(index))
    return result
  })
}

function snippetFor(board: Board): string {
  const parts: string[] = []
  for (const element of board.elements ?? []) {
    if (element.type === 'text') parts.push(element.text)
    if (element.type === 'graph') {
      for (const expression of element.expressions) parts.push(expression.input)
    }
    if (parts.join(' ').length > 500) break
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 500)
}

function sanitizeBoard(input: Board): Board {
  if (!input || !safeId(input.id) || !Array.isArray(input.elements)) {
    throw new Error('Invalid board')
  }
  return {
    id: input.id,
    title: String(input.title || 'Untitled board').slice(0, 160),
    createdAt: Number(input.createdAt) || Date.now(),
    updatedAt: Date.now(),
    elements: input.elements,
    view: input.view ?? { x: 0, y: 0, zoom: 1 },
    grid: input.grid === 'dots' || input.grid === 'plain' ? input.grid : 'grid',
    version: 1,
  }
}

async function imageProtocol(file: string): Promise<Response> {
  const imagePath = path.join(imagesDir(), file)
  try {
    const data = await fs.readFile(imagePath)
    return new Response(data, {
      headers: {
        'content-type': mimeFor(path.extname(imagePath)),
        'cache-control': 'max-age=31536000',
        // Boards are drawn onto a canvas, so images must load in CORS mode or
        // the canvas becomes tainted and thumbnails/PNG export start to fail.
        'access-control-allow-origin': '*',
      },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}

async function cameraProxy(request: Request): Promise<Response> {
  const target = new URL(request.url).searchParams.get('u')
  if (!target) return new Response('Bad request', { status: 400 })
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return new Response('Unsupported protocol', { status: 400 })
  }
  try {
    const upstream = await net.fetch(url.href, { signal: request.signal, redirect: 'follow' })
    const type = upstream.headers.get('content-type') ?? 'image/jpeg'
    if (!type.startsWith('image/') && !type.startsWith('multipart/x-mixed-replace')) {
      return new Response('Unsupported stream', { status: 415 })
    }
    // IP cameras usually do not send CORS headers. MediaPipe draws each frame
    // into a canvas, so the response has to stay readable from the renderer.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'content-type': type,
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      },
    })
  } catch {
    return new Response('Camera unavailable', { status: 502 })
  }
}

function mimeFor(extension: string): string {
  switch (extension.toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8'
    case '.js':
      return 'text/javascript; charset=utf-8'
    case '.css':
      return 'text/css; charset=utf-8'
    case '.json':
      return 'application/json; charset=utf-8'
    case '.wasm':
      return 'application/wasm'
    case '.task':
      return 'application/octet-stream'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.svg':
      return 'image/svg+xml'
    case '.ico':
      return 'image/x-icon'
    case '.woff2':
      return 'font/woff2'
    case '.woff':
      return 'font/woff'
    default:
      return 'application/octet-stream'
  }
}

function registerAssetsProtocol(): void {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.hostname === 'images') {
        const file = decodeURIComponent(url.pathname.replace(/^\//, ''))
        if (!/^[a-f0-9]{40}\.(png|jpg|jpeg|webp|gif)$/i.test(file)) {
          return new Response('Not found', { status: 404 })
        }
        return imageProtocol(file)
      }
      if (url.hostname === 'camera') return cameraProxy(request)
      if (url.hostname !== 'bundle') return new Response('Not found', { status: 404 })
      let pathname = decodeURIComponent(url.pathname)
      if (pathname === '/' || pathname === '') pathname = '/index.html'
      const resolved = path.resolve(DIST, `.${pathname}`)
      if (!resolved.startsWith(path.resolve(DIST) + path.sep) && resolved !== path.resolve(DIST)) {
        return new Response('Not found', { status: 404 })
      }
      const data = await fs.readFile(resolved)
      return new Response(data, {
        headers: {
          'content-type': mimeFor(path.extname(resolved)),
          'cache-control': pathname.endsWith('index.html') ? 'no-cache' : 'max-age=3600',
        },
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function isTrustedOrigin(origin: string): boolean {
  if (origin.startsWith(APP_ORIGIN)) return true
  if (DEV_URL && origin === new URL(DEV_URL).origin) return true
  return false
}

function configurePermissions(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const origin = new URL(webContents.getURL()).origin
    if (!isTrustedOrigin(origin)) {
      callback(false)
      return
    }
    if (permission === 'media') {
      const types =
        'mediaTypes' in details && Array.isArray(details.mediaTypes) ? details.mediaTypes : []
      callback(types.length === 0 || types.includes('video'))
      return
    }
    callback(false)
  })
  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (permission !== 'media') return false
    return isTrustedOrigin(requestingOrigin)
  })
}

function createWindow(): void {
  const settings = readSettingsSync()
  const theme = settings.theme
  const backgroundColor = theme === 'dark' ? '#0D1016' : '#F5F4EF'
  const symbolColor = theme === 'dark' ? '#E8ECF3' : '#1D222B'

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor,
    title: 'Fikr',
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 16, y: 18 } }
      : {
          titleBarOverlay: {
            color: backgroundColor,
            symbolColor,
            height: 52,
          },
        }),
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  })

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.on('close', (event) => {
    if (allowClose || !mainWindow) return
    event.preventDefault()
    if (closeRequested) return
    closeRequested = true
    mainWindow.webContents.send('app:flush-request')
    setTimeout(() => {
      if (!allowClose) {
        allowClose = true
        mainWindow?.close()
      }
    }, 2000)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => undefined)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = (DEV_URL && url.startsWith(DEV_URL)) || url.startsWith(`${APP_ORIGIN}/`)
    if (!allowed) event.preventDefault()
  })
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault())

  if (DEV_URL) {
    mainWindow.loadURL(DEV_URL)
  } else {
    mainWindow.loadURL(`${APP_ORIGIN}/index.html`)
  }
}

function registerIpc(): void {
  ipcMain.handle('boards:list', async (): Promise<BoardListResult> => {
    const { index, errors } = await readIndexUnsafe()
    const boards: BoardMeta[] = []
    const missing: string[] = []
    for (const meta of index.boards) {
      try {
        await fs.access(boardPath(meta.id))
        boards.push(meta)
      } catch {
        missing.push(meta.id)
        errors.push({ file: boardPath(meta.id), message: 'Board file is missing' })
      }
    }
    if (missing.length > 0) {
      await mutateIndex((current) => {
        current.boards = current.boards.filter((meta) => !missing.includes(meta.id))
      }).catch(() => undefined)
    }
    return { boards: boards.sort((a, b) => b.updatedAt - a.updatedAt), errors }
  })

  ipcMain.handle('boards:get', async (_event, id: string): Promise<Board | null> => {
    if (!safeId(id)) return null
    try {
      const raw = JSON.parse(await fs.readFile(boardPath(id), 'utf8')) as Board
      if (raw.version !== 1 || !Array.isArray(raw.elements) || raw.id !== id) return null
      return raw
    } catch {
      return null
    }
  })

  ipcMain.handle('boards:save', async (_event, input: Board, thumb?: string): Promise<BoardMeta> => {
    const board = sanitizeBoard(input)
    await fs.mkdir(boardsDir(), { recursive: true })
    const content = JSON.stringify(board)
    if (content.length > 120 * 1024 * 1024) throw new Error('Board is too large')
    await writeAtomic(boardPath(board.id), content)
    const safeThumb =
      typeof thumb === 'string' && thumb.startsWith('data:image/') && thumb.length < 2_000_000
        ? thumb
        : undefined
    return mutateIndex((index) => {
      const existing = index.boards.find((meta) => meta.id === board.id)
      const meta: BoardMeta = {
        id: board.id,
        title: board.title,
        createdAt: board.createdAt,
        updatedAt: board.updatedAt,
        grid: board.grid,
        thumb: safeThumb ?? existing?.thumb,
        snippet: snippetFor(board),
      }
      index.boards = index.boards.filter((item) => item.id !== board.id)
      index.boards.push(meta)
      return meta
    })
  })

  ipcMain.handle('boards:delete', async (_event, id: string): Promise<void> => {
    if (!safeId(id)) throw new Error('Invalid board id')
    await fs.rm(boardPath(id), { force: true })
    await mutateIndex((index) => {
      index.boards = index.boards.filter((meta) => meta.id !== id)
    })
  })

  ipcMain.handle('images:open', async (): Promise<{ dataUrl: string; name: string; width: number; height: number } | null> => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Insert image',
      properties: ['openFile'],
      filters: [
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'All files', extensions: ['*'] },
      ],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const file = result.filePaths[0]
    const stat = await fs.stat(file)
    if (stat.size > 25 * 1024 * 1024) throw new Error('Image is larger than 25 MB')
    const extension = path.extname(file).toLowerCase()
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.webp'
          ? 'image/webp'
          : extension === '.gif'
            ? 'image/gif'
            : 'image/jpeg'
    const data = await fs.readFile(file)
    return {
      dataUrl: `data:${mime};base64,${data.toString('base64')}`,
      name: path.basename(file),
      width: 0,
      height: 0,
    }
  })

  ipcMain.handle('images:save', async (_event, dataUrl: string, extension: string): Promise<string> => {
    const match = /^data:image\/(png|jpeg|webp|gif);base64,(.+)$/s.exec(dataUrl)
    if (!match) throw new Error('Unsupported image data')
    const ext = extension === 'jpeg' ? 'jpg' : extension
    if (!['png', 'jpg', 'webp', 'gif'].includes(ext)) throw new Error('Unsupported image extension')
    const data = Buffer.from(match[2], 'base64')
    if (data.length > 25 * 1024 * 1024) throw new Error('Image is larger than 25 MB')
    const hash = createHash('sha1').update(data).digest('hex')
    const file = `${hash}.${ext}`
    await fs.mkdir(imagesDir(), { recursive: true })
    await fs.writeFile(path.join(imagesDir(), file), data)
    return `app://images/${file}`
  })

  ipcMain.handle('png:save', async (_event, dataUrl: string, suggestedName: string): Promise<boolean> => {
    if (!mainWindow) return false
    const match = /^data:image\/png;base64,(.+)$/s.exec(dataUrl)
    if (!match) throw new Error('Invalid PNG data')
    const clean = suggestedName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim() || 'Fikr board'
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export PNG',
      defaultPath: path.join(app.getPath('pictures'), `${clean}.png`),
      filters: [{ name: 'PNG image', extensions: ['png'] }],
    })
    if (result.canceled || !result.filePath) return false
    await fs.writeFile(result.filePath, Buffer.from(match[1], 'base64'))
    return true
  })

  ipcMain.handle('settings:get', async (): Promise<Settings> => readSettingsSync())

  ipcMain.handle('settings:save', async (_event, input: Settings): Promise<void> => {
    const settings: Settings = {
      theme: input.theme === 'dark' ? 'dark' : 'light',
      locale: input.locale === 'ru' ? 'ru' : 'en',
      grid: input.grid === 'dots' || input.grid === 'plain' ? input.grid : 'grid',
      cursor:
        input.cursor === 'system' || input.cursor === 'brush' ? input.cursor : 'crosshair',
      seeded: Boolean(input.seeded),
    }
    await writeAtomic(settingsPath(), JSON.stringify(settings))
  })

  ipcMain.on('app:set-titlebar-theme', (_event, theme: Theme) => {
    if (!mainWindow || process.platform === 'darwin') return
    const dark = theme === 'dark'
    mainWindow.setBackgroundColor(dark ? '#0D1016' : '#F5F4EF')
    try {
      mainWindow.setTitleBarOverlay({
        color: dark ? '#0D1016' : '#F5F4EF',
        symbolColor: dark ? '#E8ECF3' : '#1D222B',
        height: 52,
      })
    } catch {
      // Older Windows builds may not support a custom overlay.
    }
  })

  ipcMain.on('app:reveal-file', (_event, file: string) => {
    if (typeof file === 'string' && file.length > 0) shell.showItemInFolder(file)
  })

  ipcMain.on('app:flush-done', () => {
    if (!mainWindow) return
    allowClose = true
    if (closeRequested) mainWindow.close()
  })
}

app.whenReady().then(async () => {
  await fs.mkdir(boardsDir(), { recursive: true }).catch(() => undefined)
  await fs.mkdir(imagesDir(), { recursive: true }).catch(() => undefined)
  registerAssetsProtocol()
  configurePermissions()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
