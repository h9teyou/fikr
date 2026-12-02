import type {
  Board,
  BoardListResult,
  BoardMeta,
  FikrBridge,
  ImagePayload,
  Settings,
} from '../engine/types'

const SETTINGS_KEY = 'fikr.settings'
const DB_NAME = 'fikr.boards'
const STORE = 'boards'

interface BoardRecord {
  board: Board
  thumb?: string
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'board.id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open storage'))
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage request failed'))
  })
}

function snippetFor(board: Board): string {
  const parts: string[] = []
  for (const element of board.elements ?? []) {
    if (element.type === 'text') parts.push(element.text)
    if (element.type === 'graph') {
      for (const expression of element.expressions) parts.push(expression.input)
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 500)
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await openDatabase()
  try {
    const transaction = db.transaction(STORE, mode)
    const store = transaction.objectStore(STORE)
    const result = await fn(store)
    return result
  } finally {
    db.close()
  }
}

function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Partial<Settings>
    return {
      theme: raw.theme === 'dark' ? 'dark' : 'light',
      locale: raw.locale === 'ru' ? 'ru' : 'en',
      grid: raw.grid === 'dots' || raw.grid === 'plain' ? raw.grid : 'grid',
      cursor: raw.cursor === 'system' || raw.cursor === 'brush' ? raw.cursor : 'crosshair',
      seeded: Boolean(raw.seeded),
    }
  } catch {
    return { theme: 'light', locale: 'en', grid: 'grid', cursor: 'crosshair', seeded: false }
  }
}

function metaFromRecord(record: BoardRecord): BoardMeta {
  return {
    id: record.board.id,
    title: record.board.title,
    createdAt: record.board.createdAt,
    updatedAt: record.board.updatedAt,
    grid: record.board.grid,
    thumb: record.thumb,
    snippet: snippetFor(record.board),
  }
}

function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif'
    input.style.display = 'none'
    input.addEventListener('change', () => {
      resolve(input.files?.[0] ?? null)
      input.remove()
    })
    input.addEventListener('cancel', () => {
      resolve(null)
      input.remove()
    })
    document.body.append(input)
    input.click()
  })
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
}

function createWebBridge(): FikrBridge {
  const list = async (): Promise<BoardListResult> => {
    try {
      const records = await withStore<BoardRecord[]>('readonly', (store) =>
        requestToPromise(store.getAll() as IDBRequest<BoardRecord[]>),
      )
      return {
        boards: records.map(metaFromRecord).sort((a, b) => b.updatedAt - a.updatedAt),
        errors: [],
      }
    } catch (error) {
      return {
        boards: [],
        errors: [{ file: 'IndexedDB', message: error instanceof Error ? error.message : 'Storage error' }],
      }
    }
  }

  return {
    platform: 'web',
    isDesktop: false,
    listBoards: list,
    async getBoard(id) {
      try {
        const record = await withStore<BoardRecord | undefined>('readonly', (store) =>
          requestToPromise(store.get(id) as IDBRequest<BoardRecord | undefined>),
        )
        return record?.board ?? null
      } catch {
        return null
      }
    },
    async saveBoard(board, thumb) {
      const previous = await withStore<BoardRecord | undefined>('readonly', (store) =>
        requestToPromise(store.get(board.id) as IDBRequest<BoardRecord | undefined>),
      )
      const record: BoardRecord = { board: { ...board, updatedAt: Date.now() }, thumb: thumb ?? previous?.thumb }
      await withStore('readwrite', (store) => requestToPromise(store.put(record)))
      return metaFromRecord(record)
    },
    async deleteBoard(id) {
      await withStore('readwrite', (store) => requestToPromise(store.delete(id)))
    },
    async openImage(): Promise<ImagePayload | null> {
      const file = await pickImageFile()
      if (!file) return null
      return { dataUrl: await fileToDataUrl(file), name: file.name, width: 0, height: 0 }
    },
    async saveImage(dataUrl) {
      return dataUrl
    },
    async savePng(dataUrl, suggestedName) {
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `${suggestedName || 'Fikr board'}.png`
      document.body.append(link)
      link.click()
      link.remove()
      return true
    },
    async getSettings() {
      return readSettings()
    },
    async saveSettings(settings) {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    },
    setTitleBarTheme() {
      // The browser build has no native title bar.
    },
    revealFile() {
      // Not available in the browser build.
    },
    onFlushRequest() {
      return () => undefined
    },
    flushDone() {
      // The browser build has nothing to flush.
    },
  }
}

let cached: FikrBridge | null = null

export function getBridge(): FikrBridge {
  if (cached) return cached
  const external = (window as unknown as { fikr?: FikrBridge }).fikr
  cached = external ?? createWebBridge()
  return cached
}

export function isMac(): boolean {
  const bridge = getBridge()
  if (bridge.platform === 'darwin') return true
  return /Mac/i.test(navigator.platform)
}
