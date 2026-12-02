export type GestureState = 'idle' | 'draw' | 'pause' | 'erase'

export interface GestureEvent {
  state: GestureState
  pointer: { x: number; y: number } | null
  startDraw: boolean
  endDraw: boolean
  erase: boolean
}

const listeners = new Set<(event: GestureEvent) => void>()

export function emitGesture(event: GestureEvent): void {
  for (const listener of listeners) listener(event)
}

export function subscribeGesture(listener: (event: GestureEvent) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
