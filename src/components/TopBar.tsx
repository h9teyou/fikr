import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CircleHelp,
  Copy,
  Download,
  Grid2x2,
  Hand,
  Moon,
  Redo2,
  Settings,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { GridStyle, Theme } from '../engine/types'
import { useI18n } from '../lib/i18n'
import type { SaveStatus } from '../lib/storage'
import { Menu } from './Menu'

interface TopBarProps {
  title: string
  theme: Theme
  grid: GridStyle
  saveStatus: SaveStatus
  canUndo: boolean
  canRedo: boolean
  handOpen: boolean
  onBack: () => void
  onTitleChange: (title: string) => void
  onUndo: () => void
  onRedo: () => void
  onToggleTheme: () => void
  onCycleGrid: () => void
  onToggleHand: () => void
  onShortcuts: () => void
  onSettings: () => void
  onExport: () => void
  onDuplicate: () => void
  onDelete: () => void
  onRetrySave: () => void
}

export function TopBar({
  title,
  theme,
  grid,
  saveStatus,
  canUndo,
  canRedo,
  handOpen,
  onBack,
  onTitleChange,
  onUndo,
  onRedo,
  onToggleTheme,
  onCycleGrid,
  onToggleHand,
  onShortcuts,
  onSettings,
  onExport,
  onDuplicate,
  onDelete,
  onRetrySave,
}: TopBarProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(title)
  const inputRef = useRef<HTMLInputElement>(null)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    setDraft(title)
  }, [title])

  useEffect(() => {
    if (saveStatus === 'error') {
      setAnnouncement(t('editor.saveFailed'))
      return
    }
    if (saveStatus === 'saved') {
      const timer = window.setTimeout(() => setAnnouncement(t('editor.savedAnnounce')), 700)
      return () => window.clearTimeout(timer)
    }
    setAnnouncement('')
    return undefined
  }, [saveStatus, t])

  const commitTitle = () => {
    const value = draft.trim() || t('board.untitled')
    setDraft(value)
    if (value !== title) onTitleChange(value)
  }

  const width = Math.min(360, Math.max(96, draft.length * 8.3 + 28))

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn no-drag"
          onClick={onBack}
          aria-label={t('editor.back')}
          title={t('editor.back')}
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <div className="topbar-divider" role="separator" />
        <input
          ref={inputRef}
          className="title-input no-drag"
          style={{ width: `${width}px` }}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitTitle()
              inputRef.current?.blur()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              setDraft(title)
              inputRef.current?.blur()
            }
          }}
          aria-label={t('board.titleLabel')}
          maxLength={160}
          spellCheck={false}
        />
        <span className={`save-status save-status-${saveStatus}`} aria-hidden="true">
          {saveStatus === 'error' ? (
            <AlertCircle size={14} />
          ) : saveStatus === 'saved' ? (
            <Check size={14} />
          ) : (
            <span className="save-dot" />
          )}
          {saveStatus === 'saving'
            ? t('editor.saving')
            : saveStatus === 'error'
              ? t('editor.saveFailed')
              : saveStatus === 'saved'
                ? t('editor.saved')
                : ''}
        </span>
        {saveStatus === 'error' ? (
          <button type="button" className="link-btn save-retry no-drag" onClick={onRetrySave}>
            {t('common.retry')}
          </button>
        ) : null}
        <span className="sr-only" role="status" aria-live="polite">
          {announcement}
        </span>
      </div>

      <div className="topbar-right">
        <div className="icon-group">
          <button
            type="button"
            className="icon-btn"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={t('editor.undo')}
            title={t('editor.undo')}
          >
            <Undo2 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={t('editor.redo')}
            title={t('editor.redo')}
          >
            <Redo2 size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="topbar-divider" role="separator" />
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={t('editor.theme')}
          title={t('editor.theme')}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onCycleGrid}
          aria-label={`${t('editor.grid')}: ${
            grid === 'grid' ? t('editor.gridGrid') : grid === 'dots' ? t('editor.gridDots') : t('editor.gridPlain')
          }`}
          title={`${t('editor.grid')}: ${
            grid === 'grid' ? t('editor.gridGrid') : grid === 'dots' ? t('editor.gridDots') : t('editor.gridPlain')
          }`}
        >
          <Grid2x2 size={17} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleHand}
          aria-pressed={handOpen}
          aria-label={t('editor.hand')}
          title={t('editor.hand')}
        >
          <Hand size={17} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onShortcuts}
          aria-label={t('editor.shortcuts')}
          title={t('editor.shortcuts')}
        >
          <CircleHelp size={17} />
        </button>
        <Menu
          label={t('editor.more')}
          items={[
            {
              id: 'settings',
              label: t('editor.settings'),
              icon: <Settings size={16} />,
              shortcut: 'Ctrl+,',
              onSelect: onSettings,
            },
            {
              id: 'export',
              label: t('editor.export'),
              icon: <Download size={16} />,
              shortcut: 'Ctrl+Shift+E',
              onSelect: onExport,
            },
            {
              id: 'duplicate',
              label: t('editor.duplicate'),
              icon: <Copy size={16} />,
              onSelect: onDuplicate,
            },
            {
              id: 'delete',
              label: t('editor.delete'),
              icon: <Trash2 size={16} />,
              danger: true,
              onSelect: onDelete,
            },
          ]}
        />
      </div>
    </header>
  )
}
