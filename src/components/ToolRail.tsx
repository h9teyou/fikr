import type { ReactNode } from 'react'
import {
  Circle,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  LineChart,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pen,
  Square,
  Type,
} from 'lucide-react'
import type { Tool } from '../engine/types'
import { TOOL_SHORTCUTS } from '../lib/hotkeys'
import { useI18n, type MessageKey } from '../lib/i18n'

const TOOL_LABELS: Record<Tool, MessageKey> = {
  select: 'tool.select',
  hand: 'tool.hand',
  pen: 'tool.pen',
  highlighter: 'tool.highlighter',
  eraser: 'tool.eraser',
  text: 'tool.text',
  line: 'tool.line',
  arrow: 'tool.arrow',
  rect: 'tool.rect',
  ellipse: 'tool.ellipse',
  graph: 'tool.graph',
  image: 'tool.image',
}

const TOOL_ICONS: Record<Tool, ReactNode> = {
  select: <MousePointer2 size={18} />,
  hand: <Hand size={18} />,
  pen: <Pen size={18} />,
  highlighter: <Highlighter size={18} />,
  eraser: <Eraser size={18} />,
  text: <Type size={18} />,
  line: <Minus size={18} />,
  arrow: <MoveUpRight size={18} />,
  rect: <Square size={18} />,
  ellipse: <Circle size={18} />,
  graph: <LineChart size={18} />,
  image: <ImagePlus size={18} />,
}

const TOOL_GROUPS: Tool[][] = [
  ['select', 'hand'],
  ['pen', 'highlighter', 'eraser'],
  ['text', 'line', 'arrow', 'rect', 'ellipse'],
  ['graph', 'image'],
]

const FLAT_TOOLS = TOOL_GROUPS.flat()

interface ToolRailProps {
  tool: Tool
  onToolChange: (tool: Tool) => void
}

export function ToolRail({ tool, onToolChange }: ToolRailProps) {
  const { t } = useI18n()

  return (
    <div className="tool-rail" role="toolbar" aria-orientation="vertical" aria-label={t('tool.rail')}>
      {TOOL_GROUPS.map((group, groupIndex) => (
        <div className="tool-group" key={group.join('-')}>
          {groupIndex > 0 ? <div className="tool-divider" role="separator" /> : null}
          {group.map((item) => {
            const active = item === tool
            const index = FLAT_TOOLS.indexOf(item)
            return (
              <button
                key={item}
                id={`tool-btn-${item}`}
                type="button"
                className="tool-btn"
                aria-pressed={active}
                aria-label={t(TOOL_LABELS[item])}
                aria-keyshortcuts={TOOL_SHORTCUTS[item]}
                tabIndex={active ? 0 : -1}
                data-tip={`${t(TOOL_LABELS[item])}  ${TOOL_SHORTCUTS[item]}`}
                onClick={() => onToolChange(item)}
                onKeyDown={(event) => {
                  let nextIndex: number | null = null
                  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = index + 1
                  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = index - 1
                  if (event.key === 'Home') nextIndex = 0
                  if (event.key === 'End') nextIndex = FLAT_TOOLS.length - 1
                  if (nextIndex === null) return
                  event.preventDefault()
                  const wrapped = (nextIndex + FLAT_TOOLS.length) % FLAT_TOOLS.length
                  document.getElementById(`tool-btn-${FLAT_TOOLS[wrapped]}`)?.focus()
                }}
              >
                <span aria-hidden="true">{TOOL_ICONS[item]}</span>
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
