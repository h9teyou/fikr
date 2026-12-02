import { DEFAULT_CAMERA, type CameraPrefs, type CameraSource } from '../engine/types'

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

/**
 * Accepts the value people copy from CompAir's config.json (`source`) or a bare
 * `host:port`. Android's IP Webcam publishes its MJPEG stream at `/video`, so a
 * host without a path gets that suffix. Anything that is not plain HTTP cannot
 * be consumed by an <img> element, so it is rejected instead of failing later.
 */
export function normalizeCameraUrl(input: string, source: CameraSource): string | null {
  const trimmed = input.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  const candidate = SCHEME.test(trimmed) ? trimmed : `http://${trimmed}`
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (!url.hostname) return null
  if ((url.pathname === '/' || url.pathname === '') && source === 'android') {
    url.pathname = '/video'
  }
  return url.href
}

/**
 * Packaged Fikr runs from `app://bundle`, which is a secure origin, and IP
 * cameras do not send CORS headers. Route those streams through the Electron
 * proxy so MediaPipe can read frames without tainting its canvas.
 */
export function cameraStreamUrl(raw: string, source: CameraSource): string | null {
  const normalized = normalizeCameraUrl(raw, source)
  if (!normalized) return null
  if (typeof window !== 'undefined' && window.location.protocol === 'app:') {
    return `app://camera/?u=${encodeURIComponent(normalized)}`
  }
  return normalized
}

export function sanitizeCameraPrefs(input: unknown): CameraPrefs {
  const raw = input && typeof input === 'object' ? (input as Partial<CameraPrefs>) : {}
  return {
    source: raw.source === 'android' || raw.source === 'ios' ? raw.source : DEFAULT_CAMERA.source,
    androidUrl: typeof raw.androidUrl === 'string' ? raw.androidUrl : '',
    iosUrl: typeof raw.iosUrl === 'string' ? raw.iosUrl : '',
    previewVisible: raw.previewVisible !== false,
  }
}
