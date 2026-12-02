const cache = new Map<string, HTMLImageElement>()
const listeners = new Set<() => void>()
const failed = new Set<string>()

export function onImageLoaded(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getLoadedImage(src: string): HTMLImageElement | null {
  const image = cache.get(src)
  if (image?.complete && image.naturalWidth > 0) return image
  if (!image && !failed.has(src)) {
    const next = new Image()
    // Load sidecar images in CORS mode so drawing them does not taint the
    // canvas used for thumbnails and PNG export.
    next.crossOrigin = 'anonymous'
    next.decoding = 'async'
    next.onload = () => {
      cache.set(src, next)
      listeners.forEach((listener) => listener())
    }
    next.onerror = () => {
      failed.add(src)
      listeners.forEach((listener) => listener())
    }
    next.src = src
    cache.set(src, next)
  }
  return image?.complete && image.naturalWidth > 0 ? image : null
}

export function ensureImage(src: string): Promise<HTMLImageElement> {
  const existing = getLoadedImage(src)
  if (existing) return Promise.resolve(existing)
  return new Promise((resolve, reject) => {
    const existing = cache.get(src)
    const image = existing ?? new Image()
    if (!existing) image.crossOrigin = 'anonymous'
    image.onload = () => {
      cache.set(src, image)
      listeners.forEach((listener) => listener())
      resolve(image)
    }
    image.onerror = () => reject(new Error('Image could not be loaded'))
    if (!cache.has(src)) image.src = src
    cache.set(src, image)
  })
}

export async function ensureImages(sources: string[]): Promise<void> {
  await Promise.all(
    [...new Set(sources)].map((src) => ensureImage(src).catch(() => undefined)),
  )
}

export function decodeImage(dataUrl: string): Promise<HTMLImageElement> {
  return ensureImage(dataUrl)
}

export async function compressImage(
  dataUrl: string,
  maxDimension = 2400,
  quality = 0.88,
): Promise<{ dataUrl: string; extension: string; width: number; height: number }> {
  const image = await decodeImage(dataUrl)
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, width, height)
  const webp = canvas.toDataURL('image/webp', quality)
  if (webp.startsWith('data:image/webp')) {
    return { dataUrl: webp, extension: 'webp', width, height }
  }
  const png = canvas.toDataURL('image/png')
  return { dataUrl: png, extension: 'png', width, height }
}
