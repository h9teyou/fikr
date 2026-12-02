import type { Element } from '../engine/types'
import { createId, deepClone } from './ids'

let clipboard: Element[] = []

export function copyElements(elements: Element[]): void {
  clipboard = deepClone(elements)
}

export function hasClipboardElements(): boolean {
  return clipboard.length > 0
}

export function pasteElements(offset = 24): Element[] {
  return clipboard.map((element) => {
    const clone = deepClone(element)
    clone.id = createId()
    if (clone.type === 'stroke') {
      clone.points = clone.points.map((point) => ({ ...point, x: point.x + offset, y: point.y + offset }))
    } else if (clone.type === 'graph' || clone.type === 'text' || clone.type === 'image') {
      clone.x += offset
      clone.y += offset
    } else {
      clone.x += offset
      clone.y += offset
    }
    return clone
  })
}

export function duplicateElements(elements: Element[]): Element[] {
  const clones = elements.map((element) => {
    const clone = deepClone(element)
    clone.id = createId()
    if (clone.type === 'stroke') {
      clone.points = clone.points.map((point) => ({ ...point, x: point.x + 24, y: point.y + 24 }))
    } else {
      clone.x += 24
      clone.y += 24
    }
    return clone
  })
  return clones
}
