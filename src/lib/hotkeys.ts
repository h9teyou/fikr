import type { Tool } from '../engine/types'
import { isMac } from './bridge'
import type { MessageKey } from './i18n'

export const TOOL_SHORTCUTS: Record<Tool, string> = {
  select: 'V',
  hand: 'H',
  pen: 'P',
  highlighter: 'M',
  eraser: 'E',
  text: 'T',
  line: 'L',
  arrow: 'A',
  rect: 'R',
  ellipse: 'O',
  graph: 'G',
  image: 'I',
}

const CODE_TO_TOOL: Record<string, Tool> = {
  KeyV: 'select',
  KeyH: 'hand',
  KeyP: 'pen',
  KeyM: 'highlighter',
  KeyE: 'eraser',
  KeyT: 'text',
  KeyL: 'line',
  KeyA: 'arrow',
  KeyR: 'rect',
  KeyO: 'ellipse',
  KeyG: 'graph',
  KeyI: 'image',
}

export function toolFromCode(code: string): Tool | null {
  return CODE_TO_TOOL[code] ?? null
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select'
}

export function isMod(event: KeyboardEvent | MouseEvent): boolean {
  return isMac() ? event.metaKey : event.ctrlKey
}

export function displayKey(key: string): string {
  const mac = isMac()
  return key
    .replaceAll('Mod', mac ? '⌘' : 'Ctrl')
    .replaceAll('Ctrl', mac ? '⌘' : 'Ctrl')
    .replaceAll('Alt', mac ? '⌥' : 'Alt')
    .replaceAll('Shift', mac ? '⇧' : 'Shift')
}

/** Formats "Mod+Shift+Z" or "Ctrl+Z / Ctrl+Y" for display. */
export function formatShortcut(keys: string): string {
  return keys
    .split('/')
    .map((alternative) =>
      alternative
        .trim()
        .split('+')
        .map((part) => displayKey(part.trim()))
        .join('+'),
    )
    .join(' / ')
}

export interface ShortcutItem {
  label: MessageKey
  keys: string
}

export interface ShortcutGroup {
  title: MessageKey
  items: ShortcutItem[]
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'shortcuts.tools',
    items: [
      { label: 'tool.select', keys: 'V' },
      { label: 'tool.pen', keys: 'P' },
      { label: 'tool.highlighter', keys: 'M' },
      { label: 'tool.eraser', keys: 'E' },
      { label: 'tool.text', keys: 'T' },
      { label: 'tool.line', keys: 'L' },
      { label: 'tool.arrow', keys: 'A' },
      { label: 'tool.rect', keys: 'R' },
      { label: 'tool.ellipse', keys: 'O' },
      { label: 'tool.graph', keys: 'G' },
      { label: 'tool.image', keys: 'I' },
      { label: 'tool.hand', keys: 'H' },
    ],
  },
  {
    title: 'shortcuts.canvas',
    items: [
      { label: 'shortcuts.zoom', keys: 'Mod+Wheel' },
      { label: 'shortcuts.pan', keys: 'Space+Drag' },
      { label: 'shortcuts.panAlt', keys: 'Middle+Drag' },
      { label: 'shortcuts.fit', keys: 'Shift+1' },
      { label: 'shortcuts.resetZoom', keys: 'Mod+0' },
      { label: 'shortcuts.straight', keys: 'Shift' },
      { label: 'shortcuts.center', keys: 'Alt' },
      { label: 'shortcuts.brush', keys: '[ ]' },
    ],
  },
  {
    title: 'shortcuts.edit',
    items: [
      { label: 'editor.undo', keys: 'Mod+Z' },
      { label: 'editor.redo', keys: 'Mod+Shift+Z' },
      { label: 'shortcuts.selectAll', keys: 'Mod+A' },
      { label: 'shortcuts.copyPaste', keys: 'Mod+C / Mod+V' },
      { label: 'shortcuts.duplicate', keys: 'Mod+D' },
      { label: 'shortcuts.deleteSelection', keys: 'Delete' },
      { label: 'shortcuts.deselect', keys: 'Esc' },
      { label: 'shortcuts.nudge', keys: 'Arrows' },
      { label: 'shortcuts.nudgeBig', keys: 'Shift+Arrows' },
      { label: 'shortcuts.front', keys: 'Alt+]' },
      { label: 'shortcuts.back', keys: 'Alt+[' },
    ],
  },
  {
    title: 'shortcuts.files',
    items: [
      { label: 'shortcuts.newBoard', keys: 'Mod+N' },
      { label: 'shortcuts.boards', keys: 'Mod+O' },
      { label: 'shortcuts.save', keys: 'Mod+S' },
      { label: 'shortcuts.export', keys: 'Mod+Shift+E' },
      { label: 'shortcuts.hand', keys: 'Mod+Shift+H' },
      { label: 'shortcuts.help', keys: '?' },
    ],
  },
]
