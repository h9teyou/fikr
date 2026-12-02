let brushCursorValue: string | null = null

/**
 * Builds a small brush cursor at runtime. A generated image keeps the cursor
 * crisp on both themes and avoids shipping a binary asset just for the tip.
 * The hotspot (5, 27) is the bristle tip, so the stroke starts where the
 * pointer is.
 */
export function brushCursor(): string {
  if (brushCursorValue) return brushCursorValue
  if (typeof document === 'undefined') return 'crosshair'
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    brushCursorValue = 'crosshair'
    return brushCursorValue
  }

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Handle with a dark outline so it stays visible on paper and slate.
  ctx.strokeStyle = '#1d222b'
  ctx.lineWidth = 7.5
  ctx.beginPath()
  ctx.moveTo(25, 5)
  ctx.lineTo(15, 15)
  ctx.stroke()

  ctx.strokeStyle = '#f8f7f2'
  ctx.lineWidth = 4.2
  ctx.beginPath()
  ctx.moveTo(25, 5)
  ctx.lineTo(15, 15)
  ctx.stroke()

  // Ferrule.
  ctx.strokeStyle = '#1d222b'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(15.5, 15.5)
  ctx.lineTo(13.5, 17.5)
  ctx.stroke()

  ctx.strokeStyle = '#c9ced8'
  ctx.lineWidth = 3.4
  ctx.beginPath()
  ctx.moveTo(15.5, 15.5)
  ctx.lineTo(13.5, 17.5)
  ctx.stroke()

  // Bristles, loaded with blue ink.
  ctx.beginPath()
  ctx.moveTo(11.2, 16.6)
  ctx.lineTo(16.6, 22)
  ctx.lineTo(4.6, 28)
  ctx.closePath()
  ctx.fillStyle = '#3b82f6'
  ctx.fill()
  ctx.strokeStyle = '#1d222b'
  ctx.lineWidth = 1.4
  ctx.stroke()

  brushCursorValue = `url("${canvas.toDataURL('image/png')}") 5 27, crosshair`
  return brushCursorValue
}
