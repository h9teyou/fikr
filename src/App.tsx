import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Board,
  BoardMeta,
  Locale,
  Settings,
  Theme,
} from './engine/types'
import { DEFAULT_SETTINGS } from './engine/types'
import { boardPng, boardThumbnail } from './engine/export'
import { createBlankBoard, createWelcomeBoard } from './engine/sample'
import { getBridge } from './lib/bridge'
import { createId } from './lib/ids'
import {
  I18nContext,
  relativeTime,
  translate,
  type I18nValue,
} from './lib/i18n'
import { applyTheme, systemLocale, systemTheme } from './lib/theme'
import { Editor } from './components/Editor'
import { Home } from './components/Home'
import { SettingsDialog } from './components/SettingsDialog'
import { ShortcutsDialog } from './components/ShortcutsDialog'
import { ToastProvider, useToast } from './components/Toast'

type Screen = { kind: 'home' } | { kind: 'editor'; board: Board }

const bridge = getBridge()

function sortBoards(boards: BoardMeta[]): BoardMeta[] {
  return [...boards].sort((a, b) => b.updatedAt - a.updatedAt)
}

function AppInner() {
  const toast = useToast()
  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS,
    theme: systemTheme(),
    locale: systemLocale(),
  }))
  const [settingsReady, setSettingsReady] = useState(false)
  const [boards, setBoards] = useState<BoardMeta[]>([])
  const [errors, setErrors] = useState<{ file: string; message: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [screen, setScreen] = useState<Screen>({ kind: 'home' })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const seededRef = useRef(false)

  const t = useCallback(
    (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
      translate(settings.locale, key, params),
    [settings.locale],
  )

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [saved, list] = await Promise.all([
          bridge.getSettings(),
          bridge.listBoards(),
        ])
        if (!alive) return
        setSettings(saved)
        setBoards(list.boards)
        setErrors(list.errors)
      } catch {
        if (!alive) return
        setErrors([{ file: 'storage', message: 'Storage is unavailable' }])
      } finally {
        if (alive) {
          setLoading(false)
          setSettingsReady(true)
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    applyTheme(settings.theme)
    document.documentElement.lang = settings.locale
  }, [settings.theme, settings.locale])

  useEffect(() => {
    if (!settingsReady) return
    void bridge.saveSettings(settings).catch(() => undefined)
  }, [settings, settingsReady])

  useEffect(() => {
    if (!settingsReady) return
    if (screen.kind !== 'home') return
    return bridge.onFlushRequest(() => bridge.flushDone())
  }, [screen.kind, settingsReady])

  // Seed a welcome board once, on the very first launch.
  useEffect(() => {
    if (!settingsReady || loading || seededRef.current) return
    seededRef.current = true
    if (settings.seeded) return
    if (boards.length > 0) {
      setSettings((value) => ({ ...value, seeded: true }))
      return
    }
    let alive = true
    void (async () => {
      try {
        const welcome = createWelcomeBoard(createId(), settings.grid)
        const thumb = await boardThumbnail(
          welcome,
          settings.theme,
          settings.locale,
        ).catch(() => undefined)
        const meta = await bridge.saveBoard(welcome, thumb)
        if (!alive) return
        setBoards([meta])
        setSettings((value) => ({ ...value, seeded: true }))
      } catch {
        if (alive) setSettings((value) => ({ ...value, seeded: true }))
      }
    })()
    return () => {
      alive = false
    }
  }, [boards.length, loading, settings, settingsReady])

  const refreshBoards = useCallback(async () => {
    try {
      const list = await bridge.listBoards()
      setBoards(list.boards)
      setErrors(list.errors)
    } catch {
      setErrors([{ file: 'storage', message: 'Storage is unavailable' }])
    }
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((value) => ({ ...value, ...patch }))
  }, [])

  const toggleTheme = useCallback(() => {
    setSettings((value) => ({
      ...value,
      theme: value.theme === 'dark' ? 'light' : 'dark',
    }))
  }, [])

  const openBoard = useCallback(
    async (id: string) => {
      try {
        const board = await bridge.getBoard(id)
        if (!board) {
          toast.push(t('error.boardOpen'), { tone: 'error' })
          return
        }
        setScreen({ kind: 'editor', board })
      } catch {
        toast.push(t('error.boardOpen'), { tone: 'error' })
      }
    },
    [t, toast],
  )

  const createBoard = useCallback(async () => {
    try {
      const board = createBlankBoard(createId(), settings.grid, t('board.untitled'))
      const meta = await bridge.saveBoard(board)
      setBoards((current) => sortBoards([meta, ...current.filter((item) => item.id !== meta.id)]))
      setQuery('')
      setScreen({ kind: 'editor', board })
    } catch {
      toast.push(t('toast.saveFailed'), { tone: 'error' })
    }
  }, [settings.grid, t, toast])

  const duplicateBoard = useCallback(
    async (source: Board, openCopy: boolean) => {
      try {
        const now = Date.now()
        const copy: Board = {
          ...structuredClone(source),
          id: createId(),
          title: `${source.title || t('board.untitled')} · ${t('board.copySuffix')}`,
          createdAt: now,
          updatedAt: now,
          version: 1,
        }
        const thumb = await boardThumbnail(
          copy,
          settings.theme,
          settings.locale,
        ).catch(() => undefined)
        const meta = await bridge.saveBoard(copy, thumb)
        setBoards((current) => sortBoards([meta, ...current.filter((item) => item.id !== meta.id)]))
        setQuery('')
        if (openCopy) setScreen({ kind: 'editor', board: copy })
        else toast.push(t('home.duplicated'), { tone: 'success' })
      } catch {
        toast.push(t('toast.saveFailed'), { tone: 'error' })
      }
    },
    [settings.locale, settings.theme, t, toast],
  )

  const duplicateFromHome = useCallback(
    async (id: string) => {
      const board = await bridge.getBoard(id)
      if (!board) {
        toast.push(t('error.boardOpen'), { tone: 'error' })
        return
      }
      await duplicateBoard(board, false)
    },
    [duplicateBoard, t, toast],
  )

  const deleteBoard = useCallback(
    async (id: string) => {
      try {
        const meta = boards.find((item) => item.id === id)
        // Keep a full copy so the delete can be reversed from the toast.
        const board = await bridge.getBoard(id)
        await bridge.deleteBoard(id)
        setBoards((current) => current.filter((item) => item.id !== id))
        const deletedFromEditor = screen.kind === 'editor' && screen.board.id === id
        if (deletedFromEditor) {
          setScreen({ kind: 'home' })
        }
        const action =
          board !== null
            ? {
                label: t('common.undo'),
                onAction: () => {
                  void (async () => {
                    try {
                      const restored = await bridge.saveBoard(board, meta?.thumb)
                      setBoards((current) =>
                        sortBoards([restored, ...current.filter((item) => item.id !== restored.id)]),
                      )
                      toast.push(t('toast.boardRestored'), { tone: 'success' })
                    } catch {
                      toast.push(t('toast.saveFailed'), { tone: 'error' })
                    }
                  })()
                },
              }
            : undefined
        toast.push(deletedFromEditor ? t('editor.boardDeleted') : t('home.deleted'), { action })
      } catch {
        toast.push(t('common.error'), { tone: 'error' })
      }
    },
    [boards, screen, t, toast],
  )

  const renameBoard = useCallback(
    async (id: string, title: string) => {
      try {
        const board = await bridge.getBoard(id)
        if (!board) return
        const meta = await bridge.saveBoard({ ...board, title })
        setBoards((current) =>
          sortBoards(current.map((item) => (item.id === id ? meta : item))),
        )
      } catch {
        toast.push(t('common.error'), { tone: 'error' })
      }
    },
    [t, toast],
  )

  const exportBoard = useCallback(
    async (board: Board) => {
      try {
        const data = await boardPng(board, settings.theme, settings.locale)
        const saved = await bridge.savePng(data, board.title || t('board.untitled'))
        if (saved) toast.push(t('editor.exported'), { tone: 'success' })
      } catch {
        toast.push(t('editor.exportFailed'), { tone: 'error' })
      }
    },
    [settings.locale, settings.theme, t, toast],
  )

  const exportFromHome = useCallback(
    async (id: string) => {
      const board = await bridge.getBoard(id)
      if (!board) {
        toast.push(t('error.boardOpen'), { tone: 'error' })
        return
      }
      await exportBoard(board)
    },
    [exportBoard, t, toast],
  )

  const handleSavedMeta = useCallback((meta: BoardMeta) => {
    setBoards((current) =>
      sortBoards([meta, ...current.filter((item) => item.id !== meta.id)]),
    )
  }, [])

  const goHome = useCallback(() => {
    setScreen({ kind: 'home' })
    void refreshBoards()
  }, [refreshBoards])

  const i18nValue = useMemo<I18nValue>(
    () => ({
      locale: settings.locale,
      setLocale: (locale: Locale) => setSettings((value) => ({ ...value, locale })),
      t: (key, params) => translate(settings.locale, key, params),
      formatEdited: (timestamp) => relativeTime(settings.locale, timestamp),
      formatDate: (timestamp) =>
        new Intl.DateTimeFormat(settings.locale, { dateStyle: 'medium' }).format(timestamp),
      formatNumber: (value, digits = 0) =>
        new Intl.NumberFormat(settings.locale, {
          maximumFractionDigits: digits,
        }).format(value),
    }),
    [settings.locale],
  )

  const platformClass =
    bridge.isDesktop && bridge.platform !== 'web' ? `is-desktop platform-${bridge.platform}` : 'is-web'

  return (
    <I18nContext.Provider value={i18nValue}>
      <div className={`app-shell ${platformClass}`}>
        {screen.kind === 'home' ? (
          <Home
            boards={boards}
            errors={errors}
            loading={loading}
            query={query}
            onQueryChange={setQuery}
            onCreate={() => void createBoard()}
            onOpen={(id) => void openBoard(id)}
            onDuplicate={(id) => void duplicateFromHome(id)}
            onDelete={(id) => void deleteBoard(id)}
            onRename={(id, title) => void renameBoard(id, title)}
            onExport={(id) => void exportFromHome(id)}
            onReveal={(file) => bridge.revealFile(file)}
            onSettings={() => setSettingsOpen(true)}
            onToggleTheme={toggleTheme}
            onShortcuts={() => setShortcutsOpen(true)}
            theme={settings.theme}
          />
        ) : (
          <Editor
            key={screen.board.id}
            board={screen.board}
            theme={settings.theme}
            cursor={settings.cursor}
            onBack={goHome}
            onNew={() => void createBoard()}
            onDuplicate={(board) => void duplicateBoard(board, true)}
            onDelete={(id) => void deleteBoard(id)}
            onExport={(board) => void exportBoard(board)}
            onSavedMeta={handleSavedMeta}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onToggleTheme={toggleTheme}
          />
        )}

        <SettingsDialog
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onChange={updateSettings}
          onShortcuts={() => {
            setSettingsOpen(false)
            setShortcutsOpen(true)
          }}
        />
        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </I18nContext.Provider>
  )
}

export function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  )
}
