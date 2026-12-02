import {
  BringToFront,
  Copy,
  Minus,
  PaintBucket,
  Plus,
  SendToBack,
  Trash2,
} from 'lucide-react'
import { INK_COLORS, INK_LABELS } from '../engine/colors'
import { INKS, type Ink, type StyleState, type Theme, type Tool } from '../engine/types'
import { useI18n } from '../lib/i18n'

interface StyleBarProps {
  tool: Tool
  style: StyleState
  theme: Theme
  selectionCount: number
  onStyleChange: (patch: Partial<StyleState>) => void
  onDuplicate: () => void
  onDelete: () => void
  onFront: () => void
  onBack: () => void
}

const WIDTHS: Partial<Record<Tool, number[]>> = {
  pen: [2, 4, 7],
  highlighter: [12, 18, 28],
  eraser: [12, 22, 40],
  line: [2, 3, 5],
  arrow: [2, 3, 5],
  rect: [2, 3, 5],
  ellipse: [2, 3, 5],
}

export function styleBarVisible(tool: Tool, selectionCount: number): boolean {
  if (tool === 'select') return selectionCount > 0
  return tool in WIDTHS || tool === 'text'
}

export function StyleBar({
  tool,
  style,
  theme,
  selectionCount,
  onStyleChange,
  onDuplicate,
  onDelete,
  onFront,
  onBack,
}: StyleBarProps) {
  const { t, locale } = useI18n()

  if (!styleBarVisible(tool, selectionCount)) return null

  const widths = WIDTHS[tool]
  const currentWidth =
    tool === 'pen'
      ? style.penWidth
      : tool === 'highlighter'
        ? style.highlighterWidth
        : tool === 'eraser'
          ? style.eraserWidth
          : style.shapeWidth

  const setWidth = (width: number) => {
    if (tool === 'pen') onStyleChange({ penWidth: width })
    else if (tool === 'highlighter') onStyleChange({ highlighterWidth: width })
    else if (tool === 'eraser') onStyleChange({ eraserWidth: width })
    else onStyleChange({ shapeWidth: width })
  }

  const widthLabel = (index: number) =>
    index === 0 ? t('style.sizeThin') : index === 1 ? t('style.sizeMedium') : t('style.sizeThick')

  return (
    <div
      id="style-bar"
      className="style-bar"
      role="toolbar"
      aria-orientation="horizontal"
      aria-label={t('tool.usesStyle')}
    >
      {tool === 'select' ? (
        <>
          <span className="style-count">
            {selectionCount === 1 ? t('selection.countOne') : t('selection.countMany', { count: selectionCount })}
          </span>
          <div className="style-sep" role="separator" />
          <button
            type="button"
            className="style-action"
            onClick={onDuplicate}
            aria-label={t('selection.duplicate')}
            title={t('selection.duplicate')}
          >
            <Copy size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="style-action"
            onClick={onFront}
            aria-label={t('selection.front')}
            title={t('selection.front')}
          >
            <BringToFront size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="style-action"
            onClick={onBack}
            aria-label={t('selection.back')}
            title={t('selection.back')}
          >
            <SendToBack size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="style-action style-action-danger"
            onClick={onDelete}
            aria-label={t('selection.delete')}
            title={t('selection.delete')}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <div className="swatches" role="group" aria-label={t('style.color')}>
            {INKS.map((ink) => (
              <button
                key={ink}
                type="button"
                className="swatch"
                aria-label={`${t('style.color')}: ${INK_LABELS[ink][locale]}`}
                aria-pressed={style.color === ink}
                title={INK_LABELS[ink][locale]}
                onClick={() => onStyleChange({ color: ink as Ink })}
              >
                <span className="swatch-dot" style={{ background: INK_COLORS[theme][ink] }} />
              </button>
            ))}
          </div>

          {widths ? (
            <>
              <div className="style-sep" role="separator" />
              <div className="widths" role="group" aria-label={t('style.width')}>
                {widths.map((width, index) => (
                  <button
                    key={width}
                    type="button"
                    className="width-btn"
                    aria-label={`${t('style.width')}: ${widthLabel(index)}`}
                    aria-pressed={currentWidth === width}
                    title={widthLabel(index)}
                    onClick={() => setWidth(width)}
                  >
                    <span
                      className={`width-dot ${tool === 'eraser' ? 'width-dot-eraser' : ''}`}
                      style={{
                        width: `${Math.min(20, 4 + index * 5)}px`,
                        height: `${Math.min(20, 4 + index * 5)}px`,
                      }}
                    />
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {tool === 'text' ? (
            <>
              <div className="style-sep" role="separator" />
              <div className="text-size" role="group" aria-label={t('style.textSize')}>
                <button
                  type="button"
                  className="style-action"
                  onClick={() => onStyleChange({ textSize: Math.max(12, style.textSize - 4) })}
                  aria-label={t('style.smaller')}
                  title={t('style.smaller')}
                >
                  <Minus size={15} aria-hidden="true" />
                </button>
                <span className="text-size-value" aria-live="off">
                  {style.textSize}
                </span>
                <button
                  type="button"
                  className="style-action"
                  onClick={() => onStyleChange({ textSize: Math.min(120, style.textSize + 4) })}
                  aria-label={t('style.larger')}
                  title={t('style.larger')}
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
              </div>
            </>
          ) : null}

          {tool === 'rect' || tool === 'ellipse' ? (
            <>
              <div className="style-sep" role="separator" />
              <button
                type="button"
                className="style-action style-toggle"
                aria-pressed={style.fill}
                onClick={() => onStyleChange({ fill: !style.fill })}
                aria-label={style.fill ? t('style.fillOn') : t('style.fillOff')}
                title={style.fill ? t('style.fillOn') : t('style.fillOff')}
              >
                <PaintBucket size={16} aria-hidden="true" />
                <span>{t('style.fill')}</span>
              </button>
            </>
          ) : null}
        </>
      )}
    </div>
  )
}
