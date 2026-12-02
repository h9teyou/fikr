import { Maximize2, Minus, Plus } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { zoomPercent } from '../engine/viewport'
import type { Viewport } from '../engine/types'

interface ZoomPillProps {
  view: Viewport
  onZoomIn: () => void
  onZoomOut: () => void
  onReset: () => void
  onFit: () => void
}

export function ZoomPill({ view, onZoomIn, onZoomOut, onReset, onFit }: ZoomPillProps) {
  const { t } = useI18n()
  return (
    <div className="zoom-pill">
      <button
        type="button"
        className="zoom-btn"
        onClick={onZoomOut}
        aria-label={t('editor.zoomOut')}
        title={t('editor.zoomOut')}
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="zoom-value"
        onClick={onReset}
        aria-label={t('editor.zoomReset')}
        title={t('editor.zoomReset')}
      >
        {zoomPercent(view)}%
      </button>
      <button
        type="button"
        className="zoom-btn"
        onClick={onZoomIn}
        aria-label={t('editor.zoomIn')}
        title={t('editor.zoomIn')}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
      <div className="zoom-sep" role="separator" />
      <button
        type="button"
        className="zoom-btn"
        onClick={onFit}
        aria-label={t('editor.fit')}
        title={t('editor.fit')}
      >
        <Maximize2 size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
