import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Lock,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react'
import type { BoardMeta, Theme } from '../engine/types'
import { isEditableTarget, isMod } from '../lib/hotkeys'
import { plural, useI18n } from '../lib/i18n'
import { BoardCard } from './BoardCard'
import { Dialog } from './Dialog'

interface HomeProps {
  boards: BoardMeta[]
  errors: { file: string; message: string }[]
  loading: boolean
  query: string
  onQueryChange: (query: string) => void
  onCreate: () => void
  onOpen: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, title: string) => void
  onExport: (id: string) => void
  onReveal: (file: string) => void
  onSettings: () => void
  onToggleTheme: () => void
  onShortcuts: () => void
  theme: Theme
}

export function Home({
  boards,
  errors,
  loading,
  query,
  onQueryChange,
  onCreate,
  onOpen,
  onDuplicate,
  onDelete,
  onRename,
  onExport,
  onReveal,
  onSettings,
  onToggleTheme,
  onShortcuts,
  theme,
}: HomeProps) {
  const { t, locale } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
  const [renameTarget, setRenameTarget] = useState<BoardMeta | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<BoardMeta | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return
      if (isMod(event) && (event.code === 'KeyK' || event.code === 'KeyF')) {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      } else if (isMod(event) && event.code === 'KeyN') {
        event.preventDefault()
        onCreate()
      } else if (event.key === '?' && !isMod(event)) {
        event.preventDefault()
        onShortcuts()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCreate, onShortcuts])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return boards
    return boards.filter((board) => {
      const haystack = `${board.title} ${board.snippet ?? ''}`.toLowerCase()
      return haystack.includes(needle)
    })
  }, [boards, query])

  const countLabel = useMemo(() => {
    if (boards.length === 1) return t('home.boardCountOne')
    const label = plural(locale, boards.length, {
      one: t('home.boardCountOne', { count: boards.length }),
      few: t('home.boardCountFew', { count: boards.length }),
      many: t('home.boardCountMany', { count: boards.length }),
    })
    return label.replace('{count}', String(boards.length))
  }, [boards.length, locale, t])

  const openRename = (board: BoardMeta) => {
    setRenameTarget(board)
    setRenameValue(board.title)
  }

  const submitRename = () => {
    if (!renameTarget) return
    const title = renameValue.trim() || t('board.untitled')
    onRename(renameTarget.id, title)
    setRenameTarget(null)
  }

  return (
    <div className="home">
      <header className="home-top">
        <div className="brand" aria-label="Fikr">
          <BrandMark />
          <span className="brand-name">Fikr</span>
        </div>
        <div className="home-top-actions">
          <div className="search-field">
            <Search size={16} aria-hidden="true" className="search-icon" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={t('home.search')}
              aria-label={t('home.searchLabel')}
              aria-keyshortcuts="Control+K"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="search-clear"
                onClick={() => {
                  onQueryChange('')
                  searchRef.current?.focus()
                }}
                aria-label={t('home.clearSearch')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-btn top-icon"
            onClick={onToggleTheme}
            aria-label={t('editor.theme')}
            title={t('editor.theme')}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            type="button"
            className="icon-btn top-icon"
            onClick={onSettings}
            aria-label={t('home.settings')}
            title={t('home.settings')}
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      <main className="home-main">
        <div className="home-heading">
          <div>
            <div className="eyebrow">
              <span>{countLabel}</span>
              {boards.length > 0 ? <span className="eyebrow-dot" aria-hidden="true" /> : null}
              {boards.length > 0 ? <span>{t('home.offline')}</span> : null}
            </div>
            <h1>{t('common.boards')}</h1>
            <p className="home-subtitle">{t('home.subtitle')}</p>
          </div>
          <button type="button" className="btn btn-primary btn-lg" onClick={onCreate}>
            <Plus size={18} aria-hidden="true" />
            {t('home.newBoard')}
          </button>
        </div>

        {errors.length > 0 ? (
          <div className="error-banner" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div className="error-banner-text">
              <strong>{t('home.loadErrors', { count: errors.length })}</strong>
              <span>{errors[0]?.message}</span>
            </div>
            <div className="error-banner-actions">
              {errors.slice(0, 2).map((error) => (
                <button
                  key={error.file}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onReveal(error.file)}
                >
                  {t('home.reveal')}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="board-grid" aria-busy="true" aria-label={t('common.loading')}>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="board-card board-skeleton">
                <div className="skeleton-preview" />
                <div className="skeleton-line" />
                <div className="skeleton-line skeleton-line-short" />
              </div>
            ))}
          </div>
        ) : boards.length === 0 ? (
          <div className="empty-state">
            <div className={`empty-art empty-art-${theme}`}>
              <div className="empty-grid" aria-hidden="true" />
              <div className="empty-stroke" aria-hidden="true" />
            </div>
            <h2>{t('home.emptyTitle')}</h2>
            <p>{t('home.emptyBody')}</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={onCreate}>
              <Plus size={18} aria-hidden="true" />
              {t('home.emptyAction')}
            </button>
            <button type="button" className="link-btn" onClick={onShortcuts}>
              {t('settings.shortcuts')}
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state empty-state-small">
            <h2>{t('home.noResultsTitle', { query: query.trim() })}</h2>
            <p>{t('home.noResultsBody')}</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onQueryChange('')
                searchRef.current?.focus()
              }}
            >
              {t('home.clearSearch')}
            </button>
          </div>
        ) : (
          <div className="board-grid">
            {filtered.map((board) => (
              <BoardCard
                key={board.id}
                board={board}
                onOpen={() => onOpen(board.id)}
                onRename={() => openRename(board)}
                onDuplicate={() => onDuplicate(board.id)}
                onDelete={() => setDeleteTarget(board)}
                onExport={() => onExport(board.id)}
              />
            ))}
            <button type="button" className="new-card" onClick={onCreate}>
              <span className="new-card-plus" aria-hidden="true">
                <Plus size={22} />
              </span>
              <span>{t('home.newBoard')}</span>
            </button>
          </div>
        )}
      </main>

      <footer className="home-foot">
        <span className="foot-note">
          <Lock size={13} aria-hidden="true" />
          {t('home.offline')}
        </span>
        <button type="button" className="link-btn" onClick={onShortcuts}>
          {t('settings.shortcuts')}
        </button>
      </footer>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={t('home.renameTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setRenameTarget(null)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={submitRename}>
              <Check size={16} aria-hidden="true" />
              {t('common.save')}
            </button>
          </>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submitRename()
          }}
        >
          <label className="field">
            <span className="field-label">{t('home.renameLabel')}</span>
            <input
              className="text-input"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              autoFocus
              maxLength={160}
              spellCheck={false}
            />
          </label>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('home.deleteTitle', { title: deleteTarget?.title ?? '' })}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (deleteTarget) onDelete(deleteTarget.id)
                setDeleteTarget(null)
              }}
            >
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

function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 32 32"
      width="30"
      height="30"
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="30" height="30" rx="9" className="brand-bg" />
      <g className="brand-grid">
        <path d="M11 5v22M21 5v22M5 11h22M5 21h22" />
      </g>
      <path d="M12 10.5h9.5M12 10.5v12M12 16h6.5" className="brand-ink" />
    </svg>
  )
}
