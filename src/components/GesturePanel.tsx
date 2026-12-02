import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Camera,
  CameraOff,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  Lock,
  MousePointer2,
  Play,
  Smartphone,
  Square,
  TriangleAlert,
  Webcam,
  X,
} from 'lucide-react'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { GestureController, classifyHand, type Landmark } from '../engine/gestures'
import { DEFAULT_CAMERA, type CameraPrefs, type CameraSource } from '../engine/types'
import { emitGesture, type GestureState } from '../lib/gestureBus'
import { cameraStreamUrl, normalizeCameraUrl, sanitizeCameraPrefs } from '../lib/camera'
import { useI18n, type MessageKey } from '../lib/i18n'

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
]

const CAMERA_KEY = 'fikr.camera'

interface GesturePanelProps {
  onClose: () => void
}

function readCameraPrefs(): CameraPrefs {
  try {
    return sanitizeCameraPrefs(JSON.parse(localStorage.getItem(CAMERA_KEY) || 'null'))
  } catch {
    return { ...DEFAULT_CAMERA }
  }
}

export function GesturePanel({ onClose }: GesturePanelProps) {
  const { t } = useI18n()
  const videoRef = useRef<HTMLVideoElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const landmarkerRef = useRef<HandLandmarker | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef(0)
  const runningRef = useRef(false)
  const controllerRef = useRef(new GestureController())
  const lastVideoTimeRef = useRef(-1)
  const lastDetectRef = useRef(0)
  const lastStateRef = useRef<GestureState>('idle')

  const [prefs, setPrefs] = useState<CameraPrefs>(readCameraPrefs)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [running, setRunning] = useState(false)
  const [starting, setStarting] = useState(false)
  const [ipLoading, setIpLoading] = useState(false)
  const ipLoadingRef = useRef(false)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [gestureState, setGestureState] = useState<GestureState>('idle')

  const source = prefs.source
  const url = source === 'android' ? prefs.androidUrl : source === 'ios' ? prefs.iosUrl : ''
  const normalizedUrl = source === 'webcam' ? null : normalizeCameraUrl(url, source)

  useEffect(() => {
    try {
      localStorage.setItem(CAMERA_KEY, JSON.stringify(prefs))
    } catch {
      // Persisting preferences is optional.
    }
  }, [prefs])

  const stop = useCallback(() => {
    runningRef.current = false
    cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    const image = imageRef.current
    if (image) {
      image.onload = null
      image.onerror = null
      image.removeAttribute('src')
    }
    landmarkerRef.current?.close()
    landmarkerRef.current = null
    controllerRef.current.reset()
    lastVideoTimeRef.current = -1
    lastStateRef.current = 'idle'
    setGestureState('idle')
    setRunning(false)
    setStarting(false)
    ipLoadingRef.current = false
    setIpLoading(false)
    emitGesture({ state: 'idle', pointer: null, startDraw: false, endDraw: false, erase: false })
  }, [])

  useEffect(() => {
    return () => {
      runningRef.current = false
      cancelAnimationFrame(rafRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      const image = imageRef.current
      if (image) {
        image.onload = null
        image.onerror = null
        image.removeAttribute('src')
      }
      landmarkerRef.current?.close()
      emitGesture({ state: 'idle', pointer: null, startDraw: false, endDraw: false, erase: false })
    }
  }, [])

  const drawOverlay = (landmarks: Landmark[][]) => {
    const canvas = overlayRef.current
    if (!canvas) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const targetW = Math.round(width * dpr)
    const targetH = Math.round(height * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(255,255,255,0.82)'
    ctx.fillStyle = 'rgba(255,255,255,0.95)'
    for (const hand of landmarks) {
      for (const [from, to] of HAND_CONNECTIONS) {
        const a = hand[from]
        const b = hand[to]
        if (!a || !b) continue
        ctx.beginPath()
        ctx.moveTo(a.x * width, a.y * height)
        ctx.lineTo(b.x * width, b.y * height)
        ctx.stroke()
      }
      for (const point of hand) {
        ctx.beginPath()
        ctx.arc(point.x * width, point.y * height, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  const loop = useCallback(() => {
    if (!runningRef.current) return
    rafRef.current = requestAnimationFrame(loop)
    const landmarker = landmarkerRef.current
    const fromStream = prefsRef.current.source === 'webcam'
    const media = fromStream ? videoRef.current : imageRef.current
    if (!landmarker || !media) return
    if (media instanceof HTMLVideoElement) {
      if (media.readyState < 2) return
      if (media.currentTime === lastVideoTimeRef.current) return
      lastVideoTimeRef.current = media.currentTime
    } else if (!media.complete || media.naturalWidth === 0) {
      return
    } else if (ipLoadingRef.current) {
      // MJPEG elements do not always fire onload before the stream closes, so
      // the first decoded frame is also treated as ready.
      ipLoadingRef.current = false
      setIpLoading(false)
    }
    const now = performance.now()
    if (now - lastDetectRef.current < (fromStream ? 30 : 66)) return
    lastDetectRef.current = now

    try {
      const result = landmarker.detectForVideo(media, now)
      const landmarks = (result.landmarks ?? []) as unknown as Landmark[][]
      const observation = landmarks[0] ? classifyHand(landmarks[0]) : null
      const output = controllerRef.current.update(observation, now)
      drawOverlay(landmarks)
      emitGesture({
        state: output.state,
        pointer: output.state === 'idle' ? null : output.pointer,
        startDraw: output.startDraw,
        endDraw: output.endDraw,
        erase: output.erase,
      })
      if (output.state !== lastStateRef.current) {
        lastStateRef.current = output.state
        setGestureState(output.state)
      }
    } catch {
      // A dropped frame is normal while the model warms up.
    }
  }, [])

  const errorFor = (error: unknown): MessageKey => {
    const name = error instanceof Error ? error.name : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'gesture.permission'
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'gesture.noCamera'
    return 'gesture.startFailed'
  }

  const start = async () => {
    if (starting || running) return
    const current = prefsRef.current
    const streamUrl =
      current.source === 'webcam'
        ? null
        : cameraStreamUrl(
            current.source === 'android' ? current.androidUrl : current.iosUrl,
            current.source,
          )
    if (current.source !== 'webcam' && !streamUrl) {
      setErrorKey('gesture.urlInvalid')
      return
    }
    setStarting(true)
    setErrorKey(null)
    try {
      const base = document.baseURI
      const wasmRoot = new URL('mediapipe/wasm/', base).href
      const modelPath = new URL('models/hand_landmarker.task', base).href
      const fileset = await FilesetResolver.forVisionTasks(wasmRoot)
      let landmarker: HandLandmarker
      try {
        landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        })
      } catch {
        landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        })
      }
      landmarkerRef.current = landmarker

      if (current.source === 'webcam') {
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
            : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        }
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        streamRef.current = stream
        const video = videoRef.current
        if (!video) throw new Error('No video element')
        video.srcObject = stream
        await video.play()

        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          const videoDevices = devices.filter((device) => device.kind === 'videoinput')
          setCameras(videoDevices)
          if (!deviceId && videoDevices[0]) setDeviceId(videoDevices[0].deviceId)
        } catch {
          // Enumerating labels is optional.
        }
      } else {
        const image = imageRef.current
        if (!image || !streamUrl) throw new Error('No image element')
        ipLoadingRef.current = true
        setIpLoading(true)
        image.onload = () => {
          if (imageRef.current !== image) return
          ipLoadingRef.current = false
          setIpLoading(false)
        }
        image.onerror = () => {
          if (imageRef.current !== image || !runningRef.current) return
          stop()
          ipLoadingRef.current = false
          setIpLoading(false)
          setErrorKey('gesture.streamFailed')
        }
        image.src = streamUrl
      }

      controllerRef.current.reset()
      lastVideoTimeRef.current = -1
      runningRef.current = true
      setRunning(true)
      setStarting(false)
      rafRef.current = requestAnimationFrame(loop)
    } catch (error) {
      landmarkerRef.current?.close()
      landmarkerRef.current = null
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      const image = imageRef.current
      if (image) {
        image.onload = null
        image.onerror = null
        image.removeAttribute('src')
      }
      setStarting(false)
      setRunning(false)
      ipLoadingRef.current = false
      setIpLoading(false)
      const key = errorFor(error)
      setErrorKey(key)
      emitGesture({ state: 'idle', pointer: null, startDraw: false, endDraw: false, erase: false })
    }
  }

  const changeSource = (next: CameraSource) => {
    if (next === source) return
    stop()
    setErrorKey(null)
    setPrefs((value) => ({ ...value, source: next }))
  }

  const changeUrl = (next: string) => {
    setPrefs((value) =>
      source === 'android' ? { ...value, androidUrl: next } : { ...value, iosUrl: next },
    )
  }

  const statusLabel =
    gestureState === 'draw'
      ? t('gesture.drawing')
      : gestureState === 'pause'
        ? t('gesture.paused')
        : gestureState === 'erase'
          ? t('gesture.erasing')
          : running
            ? ipLoading
              ? t('gesture.loading')
              : t('gesture.waiting')
            : t('gesture.off')

  const helpKey: MessageKey =
    source === 'android'
      ? 'gesture.ipHelpAndroid'
      : source === 'ios'
        ? 'gesture.ipHelpIos'
        : 'gesture.webcamHelp'

  return (
    <aside className="dock gesture-panel" aria-label={t('gesture.title')}>
      <div className="dock-head">
        <div>
          <h2 className="dock-title">{t('gesture.title')}</h2>
          <p className="dock-subtitle">{t('gesture.enableHint')}</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            stop()
            onClose()
          }}
          aria-label={t('gesture.close')}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="dock-body">
        <div className={`gesture-preview ${running ? 'is-live' : ''}`}>
          <video
            ref={videoRef}
            playsInline
            muted
            aria-label={t('gesture.preview')}
            className={source === 'webcam' ? '' : 'gesture-media-idle'}
          />
          <img
            ref={imageRef}
            alt=""
            crossOrigin="anonymous"
            className={source === 'webcam' ? 'gesture-media-idle' : ''}
          />
          <canvas ref={overlayRef} aria-hidden="true" />
          {!running || ipLoading ? (
            <div className="gesture-placeholder">
              <CameraOff size={26} aria-hidden="true" />
              <span>{starting || ipLoading ? t('gesture.loading') : t('gesture.waiting')}</span>
            </div>
          ) : null}
          {!prefs.previewVisible ? (
            <div className="gesture-conceal">
              <EyeOff size={24} aria-hidden="true" />
              <span>{t('gesture.previewHidden')}</span>
            </div>
          ) : null}
          <button
            type="button"
            className="icon-btn gesture-eye"
            aria-pressed={!prefs.previewVisible}
            aria-label={
              prefs.previewVisible ? t('gesture.previewHide') : t('gesture.previewShow')
            }
            title={prefs.previewVisible ? t('gesture.previewHide') : t('gesture.previewShow')}
            onClick={() =>
              setPrefs((value) => ({ ...value, previewVisible: !value.previewVisible }))
            }
          >
            {prefs.previewVisible ? (
              <Eye size={15} aria-hidden="true" />
            ) : (
              <EyeOff size={15} aria-hidden="true" />
            )}
          </button>
          <div className="gesture-status-chip" data-state={gestureState}>
            <span className="gesture-dot" aria-hidden="true" />
            <span role="status" aria-live="polite">
              {statusLabel}
            </span>
          </div>
        </div>

        {errorKey ? (
          <div className="gesture-error" role="alert">
            <TriangleAlert size={17} aria-hidden="true" />
            <span>{t(errorKey)}</span>
          </div>
        ) : null}

        <div className="gesture-source" role="group" aria-label={t('gesture.source')}>
          <button
            type="button"
            className="gesture-source-item"
            aria-pressed={source === 'webcam'}
            onClick={() => changeSource('webcam')}
          >
            <Webcam size={15} aria-hidden="true" />
            {t('gesture.sourceWebcam')}
          </button>
          <button
            type="button"
            className="gesture-source-item"
            aria-pressed={source === 'android'}
            onClick={() => changeSource('android')}
          >
            <Smartphone size={15} aria-hidden="true" />
            {t('gesture.sourceAndroid')}
          </button>
          <button
            type="button"
            className="gesture-source-item"
            aria-pressed={source === 'ios'}
            onClick={() => changeSource('ios')}
          >
            <Smartphone size={15} aria-hidden="true" />
            {t('gesture.sourceIos')}
          </button>
        </div>

        {source === 'webcam' ? (
          <label className="gesture-camera">
            <Camera size={15} aria-hidden="true" />
            <span className="sr-only">{t('gesture.camera')}</span>
            <select
              value={deviceId}
              onChange={(event) => {
                setDeviceId(event.target.value)
                if (running) stop()
              }}
              disabled={running}
              aria-label={t('gesture.camera')}
            >
              {cameras.length === 0 ? <option value="">{t('gesture.camera')}</option> : null}
              {cameras.map((camera, index) => (
                <option key={camera.deviceId} value={camera.deviceId}>
                  {camera.label || `${t('gesture.camera')} ${index + 1}`}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="gesture-ip">
            <label className="gesture-field-label" htmlFor="gesture-camera-address">
              {source === 'android' ? t('gesture.ipUrlAndroid') : t('gesture.ipUrlIos')}
            </label>
            <input
              id="gesture-camera-address"
              className="gesture-input"
              type="text"
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              value={url}
              placeholder={
                source === 'android'
                  ? t('gesture.ipPlaceholderAndroid')
                  : t('gesture.ipPlaceholderIos')
              }
              onChange={(event) => changeUrl(event.target.value)}
              disabled={running}
            />
          </div>
        )}

        <p className="gesture-help">{t(helpKey)}</p>

        <div className="gesture-actions">
          <button
            type="button"
            className={`btn ${running ? 'btn-secondary' : 'btn-primary'} btn-block`}
            onClick={() => (running ? stop() : void start())}
            disabled={starting || (!running && source !== 'webcam' && !normalizedUrl)}
          >
            {running ? <Square size={15} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            {running ? t('gesture.stop') : starting ? t('gesture.loading') : t('gesture.start')}
          </button>
        </div>

        <ul className="gesture-list">
          <GestureRow
            icon={<Hand size={17} />}
            title={t('gesture.draw')}
            hint={t('gesture.drawHint')}
            active={gestureState === 'draw'}
          />
          <GestureRow
            icon={<MousePointer2 size={17} />}
            title={t('gesture.pause')}
            hint={t('gesture.pauseHint')}
            active={gestureState === 'pause'}
          />
          <GestureRow
            icon={<Eraser size={17} />}
            title={t('gesture.erase')}
            hint={t('gesture.eraseHint')}
            active={gestureState === 'erase'}
          />
        </ul>

        <p className="privacy-line">
          <Lock size={13} aria-hidden="true" />
          {t('gesture.privacy')}
        </p>
        <p className="dock-hint">{t('gesture.calibrate')}</p>
      </div>
    </aside>
  )
}

function GestureRow({
  icon,
  title,
  hint,
  active,
}: {
  icon: ReactNode
  title: string
  hint: string
  active: boolean
}) {
  return (
    <li className={`gesture-row ${active ? 'is-active' : ''}`}>
      <span className="gesture-row-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="gesture-row-text">
        <strong>{title}</strong>
        <span>{hint}</span>
      </span>
    </li>
  )
}
