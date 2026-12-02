import type { Board, BoardMeta, FikrBridge } from '../engine/types'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export interface SaveQueueOptions {
  bridge: FikrBridge
  thumbnail: (board: Board) => Promise<string | undefined>
  onStatus: (status: SaveStatus, error?: unknown) => void
  delay?: number
}

/**
 * Serializes board writes and collapses rapid edits into one save.
 * A flush is safe to call repeatedly; it resolves after the latest pending
 * board has been handed to the bridge.
 */
export class SaveQueue {
  private pending: Board | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private disposed = false
  private readonly delay: number

  constructor(private readonly options: SaveQueueOptions) {
    this.delay = options.delay ?? 700
  }

  schedule(board: Board): void {
    if (this.disposed) return
    this.pending = board
    this.options.onStatus('saving')
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.drain()
    }, this.delay)
  }

  async flush(): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    await this.drain()
  }

  dispose(): void {
    this.disposed = true
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.pending = null
  }

  private async drain(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      while (this.pending) {
        const board = this.pending
        this.pending = null
        try {
          const thumb = await this.options.thumbnail(board)
          await this.options.bridge.saveBoard(board, thumb)
          if (!this.pending) this.options.onStatus('saved')
        } catch (error) {
          this.options.onStatus('error', error)
          // Keep the newest board available for an explicit retry.
          if (!this.pending) this.pending = board
          break
        }
      }
    } finally {
      this.running = false
    }
  }

  retry(): void {
    if (!this.pending) return
    this.options.onStatus('saving')
    void this.drain()
  }
}

export function metaFromBoard(board: Board, thumb?: string): BoardMeta {
  return {
    id: board.id,
    title: board.title,
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
    grid: board.grid,
    thumb,
  }
}
