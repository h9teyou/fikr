import { describe, expect, it } from 'vitest'
import {
  classifyHand,
  GestureController,
  OneEuroFilter,
  type HandObservation,
  type HandPose,
  type Landmark,
} from '../src/engine/gestures'

const wrist = { x: 0.5, y: 0.9 }
const indexMcp = { x: 0.44, y: 0.72 }
const middleMcp = { x: 0.5, y: 0.7 }
const ringMcp = { x: 0.56, y: 0.72 }
const pinkyMcp = { x: 0.62, y: 0.76 }

const extendedTips = {
  index: { x: 0.4, y: 0.42 },
  middle: { x: 0.5, y: 0.4 },
  ring: { x: 0.6, y: 0.44 },
  pinky: { x: 0.66, y: 0.5 },
}

const curledTips = {
  index: { x: 0.48, y: 0.78 },
  middle: { x: 0.52, y: 0.78 },
  ring: { x: 0.56, y: 0.79 },
  pinky: { x: 0.62, y: 0.82 },
}

function hand(options: {
  extended: (keyof typeof extendedTips)[]
  thumb: { x: number; y: number }
}): Landmark[] {
  const landmarks: Landmark[] = Array.from({ length: 21 }, () => ({ ...wrist }))
  landmarks[0] = wrist
  landmarks[4] = options.thumb
  landmarks[5] = indexMcp
  landmarks[9] = middleMcp
  landmarks[13] = ringMcp
  landmarks[17] = pinkyMcp
  for (const key of ['index', 'middle', 'ring', 'pinky'] as const) {
    const mcp = { index: indexMcp, middle: middleMcp, ring: ringMcp, pinky: pinkyMcp }[key]
    landmarks[{ index: 5, middle: 9, ring: 13, pinky: 17 }[key]] = mcp
    landmarks[{ index: 8, middle: 12, ring: 16, pinky: 20 }[key]] = options.extended.includes(key)
      ? extendedTips[key]
      : curledTips[key]
  }
  return landmarks
}

function observation(pose: HandPose, pinch = 0.8): HandObservation {
  const indexTip = pose === 'fist' || pose === 'palm' ? { x: 0.5, y: 0.7 } : { x: 0.4, y: 0.5 }
  return {
    pose,
    pinch,
    extended: {
      index: pose === 'point' || pose === 'two' || pose === 'palm',
      middle: pose === 'two' || pose === 'palm',
      ring: pose === 'palm',
      pinky: pose === 'palm',
    },
    point: indexTip,
    palm: { x: 0.5, y: 0.7 },
    indexTip,
    landmarks: [],
  }
}

describe('classifyHand', () => {
  it('rejects landmark lists that are too short', () => {
    expect(classifyHand([])).toBeNull()
    expect(classifyHand(new Array(20).fill({ x: 0, y: 0 }))).toBeNull()
  })

  it('detects a pointing hand', () => {
    const result = classifyHand(hand({ extended: ['index'], thumb: { x: 0.28, y: 0.72 } }))
    expect(result?.pose).toBe('point')
    expect(result?.extended.index).toBe(true)
    expect(result?.pinch).toBeGreaterThan(0.45)
  })

  it('detects a fist', () => {
    const result = classifyHand(hand({ extended: [], thumb: { x: 0.48, y: 0.78 } }))
    expect(result?.pose).toBe('fist')
  })

  it('detects two fingers and a palm', () => {
    expect(
      classifyHand(hand({ extended: ['index', 'middle'], thumb: { x: 0.3, y: 0.72 } }))?.pose,
    ).toBe('two')
    expect(
      classifyHand(
        hand({ extended: ['index', 'middle', 'ring', 'pinky'], thumb: { x: 0.3, y: 0.72 } }),
      )?.pose,
    ).toBe('palm')
  })

  it('measures a pinch', () => {
    const result = classifyHand(hand({ extended: ['index'], thumb: { x: 0.41, y: 0.44 } }))
    expect(result?.pinch).toBeLessThan(0.3)
  })
})

describe('OneEuroFilter', () => {
  it('returns the first sample unchanged', () => {
    const filter = new OneEuroFilter()
    expect(filter.filter({ x: 0.2, y: 0.4 }, 0)).toEqual({ x: 0.2, y: 0.4 })
  })

  it('smooths later samples', () => {
    const filter = new OneEuroFilter()
    filter.filter({ x: 0.2, y: 0.4 }, 0)
    const next = filter.filter({ x: 0.8, y: 0.4 }, 1)
    expect(next.x).toBeGreaterThan(0.2)
    expect(next.x).toBeLessThan(0.8)
    expect(next.y).toBeCloseTo(0.4)
  })

  it('starts fresh after reset', () => {
    const filter = new OneEuroFilter()
    filter.filter({ x: 0.2, y: 0.4 }, 0)
    filter.reset()
    expect(filter.filter({ x: 0.9, y: 0.1 }, 2)).toEqual({ x: 0.9, y: 0.1 })
  })
})

describe('GestureController', () => {
  it('delays drawing until the pointer pose is stable', () => {
    const controller = new GestureController({ drawDelayMs: 100 })
    const point = observation('point')
    expect(controller.update(point, 0).state).toBe('idle')
    const started = controller.update(point, 150)
    expect(started.state).toBe('draw')
    expect(started.startDraw).toBe(true)
    const holding = controller.update(point, 200)
    expect(holding.state).toBe('draw')
    expect(holding.startDraw).toBe(false)
  })

  it('pauses on a pinch and resumes after release', () => {
    const controller = new GestureController({ drawDelayMs: 100 })
    const point = observation('point')
    controller.update(point, 0)
    controller.update(point, 150)
    const pinched = controller.update(observation('point', 0.1), 250)
    expect(pinched.state).toBe('pause')
    expect(pinched.endDraw).toBe(true)
    expect(pinched.pinched).toBe(true)

    controller.update(point, 300)
    const resumed = controller.update(point, 500)
    expect(resumed.state).toBe('draw')
    expect(resumed.startDraw).toBe(true)
  })

  it('erases after holding a fist', () => {
    const controller = new GestureController({ fistDelayMs: 100 })
    const fist = observation('fist', 0.1)
    expect(controller.update(fist, 0).state).toBe('pause')
    const erasing = controller.update(fist, 150)
    expect(erasing.state).toBe('erase')
    expect(erasing.erase).toBe(true)
    expect(controller.update(fist, 200).state).toBe('erase')
  })

  it('ends a stroke after losing the hand beyond the grace period', () => {
    const controller = new GestureController({ drawDelayMs: 100, lostGraceMs: 200 })
    const point = observation('point')
    controller.update(point, 0)
    controller.update(point, 150)
    const grace = controller.update(null, 200)
    expect(grace.lost).toBe(true)
    expect(grace.state).toBe('draw')
    expect(grace.endDraw).toBe(false)
    const gone = controller.update(null, 400)
    expect(gone.state).toBe('idle')
    expect(gone.endDraw).toBe(true)
    expect(gone.pointer).toBeNull()
  })

  it('stays idle when no hand has ever been seen', () => {
    const controller = new GestureController()
    const out = controller.update(null, 10)
    expect(out.state).toBe('idle')
    expect(out.lost).toBe(true)
    expect(out.pointer).toBeNull()
  })

  it('mirrors the pointer horizontally', () => {
    const controller = new GestureController()
    const out = controller.update(observation('point'), 0)
    expect(out.pointer?.x).toBeCloseTo(0.6)
    expect(out.pointer?.y).toBeCloseTo(0.5)
  })
})
