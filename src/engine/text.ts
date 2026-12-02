export const TEXT_LINE_HEIGHT = 1.3

export function textFont(size: number, weight = 400): string {
  return `${weight} ${size}px "Inter Variable", Inter, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n')
  const lines: string[] = []
  for (const paragraph of paragraphs) {
    if (paragraph === '') {
      lines.push('')
      continue
    }
    const words = paragraph.split(/(\s+)/)
    let line = ''
    for (const word of words) {
      if (word === '') continue
      const candidate = line + word
      if (ctx.measureText(candidate).width <= maxWidth || line === '') {
        if (line === '' && ctx.measureText(word).width > maxWidth && word.trim().length > 0) {
          let chunk = ''
          for (const char of word) {
            if (ctx.measureText(chunk + char).width > maxWidth && chunk !== '') {
              lines.push(chunk)
              chunk = char
            } else {
              chunk += char
            }
          }
          line = chunk
        } else {
          line = candidate
        }
      } else {
        lines.push(line.trimEnd())
        line = word.trimStart()
      }
    }
    lines.push(line.trimEnd())
  }
  return lines.length > 0 ? lines : ['']
}

export function textHeight(lines: string[], size: number): number {
  return Math.max(size, lines.length * size * TEXT_LINE_HEIGHT)
}

export function measureTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  size: number,
  width: number,
): { lines: string[]; height: number } {
  ctx.save()
  ctx.font = textFont(size)
  const lines = wrapText(ctx, text, Math.max(20, width))
  ctx.restore()
  return { lines, height: textHeight(lines, size) }
}

export function textPreview(text: string, limit = 60): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean
}
