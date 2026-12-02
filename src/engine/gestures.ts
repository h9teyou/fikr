export interface Landmark {
  x: number
  y: number
  z?: number
}

export type HandPose = 'fist' | 'point' | 'two' | 'palm' | 'other'

export interface HandObservation {
  pose: HandPose
  pinch: number
  extended: { index: boolean; middle: boolean; ring: boolean; pinky: boolean }
  point: { x: number; y: number }
  palm: { x: number; y: number }
  indexTip: { x: number; y: number }
  landmarks: Landmark[]
}

const WRIST = 0
const THUMB_TIP = 4
const INDEX_MCP = 5
const INDEX_TIP = 8
const MIDDLE_MCP = 9
const MIDDLE_TIP = 12
const RING_MCP = 13
const RING_TIP = 16
const PINKY_MCP = 17
const PINKY_TIP = 20

const EXTENDED_THRESHOLD = 1.35
const PINCH_ON = 0.3
const PINCH_OFF = 0.45

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function classifyHand(landmarks: Landmark[]): HandObservation | null {
  if (landmarks.length < 21) return null
  const wrist = landmarks[WRIST]
  const middleMcp = landmarks[MIDDLE_MCP]
  const handSize = Math.max(distance(wrist, middleMcp), 0.000001)
  const reach = (mcp: number, tip: number) =>
    distance(wrist, landmarks[tip]) / Math.max(distance(wrist, landmarks[mcp]), 0.000001)
  const extended = {
    index: reach(INDEX_MCP, INDEX_TIP) > EXTENDED_THRESHOLD,
    middle: reach(MIDDLE_MCP, MIDDLE_TIP) > EXTENDED_THRESHOLD,
    ring: reach(RING_MCP, RING_TIP) > EXTENDED_THRESHOLD,
    pinky: reach(PINKY_MCP, PINKY_TIP) > EXTENDED_THRESHOLD,
  }
  const count = Object.values(extended).filter(Boolean).length
  let pose: HandPose = 'other'
  if (count === 0) pose = 'fist'
  else if (extended.index && !extended.middle && !extended.ring && !extended.pinky) pose = 'point'
  else if (extended.index && extended.middle && !extended.ring && !extended.pinky) pose = 'two'
  else if (count >= 3) pose = 'palm'

  const palm = {
    x: (landmarks[WRIST].x + landmarks[INDEX_MCP].x + landmarks[MIDDLE_MCP].x + landmarks[RING_MCP].x + landmarks[PINKY_MCP].x) / 5,
    y: (landmarks[WRIST].y + landmarks[INDEX_MCP].y + landmarks[MIDDLE_MCP].y + landmarks[RING_MCP].y + landmarks[PINKY_MCP].y) / 5,
  }

  return {
    pose,
    pinch: distance(landmarks[THUMB_TIP], landmarks[INDEX_TIP]) / handSize,
    extended,
    point: { x: landmarks[INDEX_TIP].x, y: landmarks[INDEX_TIP].y },
    palm,
    indexTip: { x: landmarks[INDEX_TIP].x, y: landmarks[INDEX_TIP].y },
    landmarks,
  }
}

export class OneEuroFilter {
  private value: { x: number; y: number } | null = null
  private velocity = { x: 0, y: 0 }
  private lastTime: number | null = null

  constructor(
    private readonly minCutoff = 1.2,
    private readonly beta = 0.35,
    private readonly derivativeCutoff = 1.0,
  ) {}

  reset() {
    this.value = null
    this.velocity = { x: 0, y: 0 }
    this.lastTime = null
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / Math.max(dt, 0.000001))
  }

  filter(point: { x: number; y: number }, timeSeconds: number): { x: number; y: number } {
    if (!this.value || this.lastTime === null) {
      this.value = { ...point }
      this.lastTime = timeSeconds
      return { ...point }
    }
    const dt = Math.max(timeSeconds - this.lastTime, 0.000001)
    this.lastTime = timeSeconds
    const rawVelocity = {
      x: (point.x - this.value.x) / dt,
      y: (point.y - this.value.y) / dt,
    }
    const velocityAlpha = this.alpha(this.derivativeCutoff, dt)
    this.velocity.x += velocityAlpha * (rawVelocity.x - this.velocity.x)
    this.velocity.y += velocityAlpha * (rawVelocity.y - this.velocity.y)
    const speed = Math.hypot(this.velocity.x, this.velocity.y)
    const cutoff = this.minCutoff + this.beta * speed
    const alpha = this.alpha(cutoff, dt)
    this.value.x += alpha * (point.x - this.value.x)
    this.value.y += alpha * (point.y - this.value.y)
    return { ...this.value }
  }
}

export interface GestureOutput {
  state: 'idle' | 'draw' | 'pause' | 'erase'
  pointer: { x: number; y: number } | null
  pose: HandPose | null
  pinched: boolean
  startDraw: boolean
  endDraw: boolean
  erase: boolean
  lost: boolean
}

export interface GestureOptions {
  drawDelayMs?: number
  fistDelayMs?: number
  lostGraceMs?: number
  pinchOn?: number
  pinchOff?: number
  smoothing?: number
}

export class GestureController {
  private filter = new OneEuroFilter()
  private state: GestureOutput['state'] = 'idle'
  private pinched = false
  private poseCandidate: HandPose | null = null
  private poseSince = 0
  private drawReadySince: number | null = null
  private fistSince: number | null = null
  private lastSeen: number | null = null
  private lastPointer: { x: number; y: number } | null = null
  private options: Required<GestureOptions>

  constructor(options: GestureOptions = {}) {
    this.options = {
      drawDelayMs: options.drawDelayMs ?? 120,
      fistDelayMs: options.fistDelayMs ?? 180,
      lostGraceMs: options.lostGraceMs ?? 550,
      pinchOn: options.pinchOn ?? PINCH_ON,
      pinchOff: options.pinchOff ?? PINCH_OFF,
      smoothing: options.smoothing ?? 1,
    }
  }

  reset() {
    this.filter.reset()
    this.state = 'idle'
    this.pinched = false
    this.poseCandidate = null
    this.poseSince = 0
    this.drawReadySince = null
    this.fistSince = null
    this.lastSeen = null
    this.lastPointer = null
  }

  update(observation: HandObservation | null, timeMs: number): GestureOutput {
    const base: GestureOutput = {
      state: this.state,
      pointer: this.lastPointer,
      pose: observation?.pose ?? null,
      pinched: this.pinched,
      startDraw: false,
      endDraw: false,
      erase: false,
      lost: false,
    }

    if (!observation) {
      if (this.lastSeen === null) {
        this.state = 'idle'
        this.lastPointer = null
        return { ...base, state: 'idle', pointer: null, lost: true }
      }
      if (timeMs - this.lastSeen > this.options.lostGraceMs) {
        const wasDrawing = this.state === 'draw'
        this.state = 'idle'
        this.lastPointer = null
        this.lastSeen = null
        this.filter.reset()
        this.drawReadySince = null
        this.fistSince = null
        return { ...base, state: 'idle', pointer: null, endDraw: wasDrawing, lost: true }
      }
      return { ...base, state: this.state, pointer: this.lastPointer, lost: true }
    }

    this.lastSeen = timeMs
    if (observation.pinch < this.options.pinchOn) this.pinched = true
    else if (observation.pinch > this.options.pinchOff) this.pinched = false
    base.pinched = this.pinched

    const activePoint =
      observation.pose === 'fist' || observation.pose === 'palm' ? observation.palm : observation.indexTip
    const mirrored = this.filter.filter({ x: 1 - activePoint.x, y: activePoint.y }, timeMs / 1000)
    const pointer = {
      x: mirrored.x,
      y: mirrored.y,
    }
    this.lastPointer = pointer

    const pose = observation.pose
    if (pose !== this.poseCandidate) {
      this.poseCandidate = pose
      this.poseSince = timeMs
    }
    const stableFor = timeMs - this.poseSince

    if (pose === 'fist') {
      if (this.fistSince === null) this.fistSince = timeMs
      if (timeMs - this.fistSince >= this.options.fistDelayMs) {
        const wasDrawing = this.state === 'draw'
        this.state = 'erase'
        this.drawReadySince = null
        return { ...base, state: 'erase', pointer, erase: true, endDraw: wasDrawing, startDraw: false }
      }
      const wasDrawing = this.state === 'draw'
      this.state = 'pause'
      this.drawReadySince = null
      return { ...base, state: 'pause', pointer, endDraw: wasDrawing, startDraw: false }
    }
    this.fistSince = null

    if (this.pinched || pose === 'palm' || pose === 'two' || pose === 'other') {
      const wasDrawing = this.state === 'draw'
      this.state = pose === 'point' && this.pinched ? 'pause' : 'pause'
      this.drawReadySince = null
      return { ...base, state: 'pause', pointer, endDraw: wasDrawing, startDraw: false }
    }

    if (pose === 'point' && !this.pinched) {
      if (this.drawReadySince === null) this.drawReadySince = timeMs
      const ready = timeMs - this.drawReadySince >= this.options.drawDelayMs
      if (ready) {
        const startDraw = this.state !== 'draw'
        this.state = 'draw'
        return { ...base, state: 'draw', pointer, startDraw, endDraw: false }
      }
    }

    return { ...base, state: this.state, pointer, startDraw: false, endDraw: false }
  }
}
