import { describe, expect, it } from 'vitest'
import { normalizeCameraUrl, sanitizeCameraPrefs } from '../src/lib/camera'

describe('normalizeCameraUrl', () => {
  it('adds the Android /video path to a bare address', () => {
    expect(normalizeCameraUrl('192.168.0.15:8080', 'android')).toBe(
      'http://192.168.0.15:8080/video',
    )
  })

  it('keeps a full Android stream URL untouched', () => {
    expect(normalizeCameraUrl('http://192.168.0.15:8080/video', 'android')).toBe(
      'http://192.168.0.15:8080/video',
    )
  })

  it('adds the Android path when only a host and scheme are given', () => {
    expect(normalizeCameraUrl('http://192.168.0.15:8080', 'android')).toBe(
      'http://192.168.0.15:8080/video',
    )
  })

  it('accepts a bare host with a path', () => {
    expect(normalizeCameraUrl('192.168.0.15:8080/video', 'android')).toBe(
      'http://192.168.0.15:8080/video',
    )
  })

  it('does not invent a path for iOS', () => {
    expect(normalizeCameraUrl('192.168.1.5:8080', 'ios')).toBe('http://192.168.1.5:8080/')
  })

  it('keeps HTTPS streams and appends the Android path when needed', () => {
    expect(normalizeCameraUrl('https://camera.local:8443', 'android')).toBe(
      'https://camera.local:8443/video',
    )
  })

  it('rejects empty values', () => {
    expect(normalizeCameraUrl('   ', 'android')).toBeNull()
  })

  it('rejects schemes an image element cannot load', () => {
    expect(normalizeCameraUrl('rtsp://192.168.0.15:554/stream', 'android')).toBeNull()
  })

  it('rejects malformed or spaced input', () => {
    expect(normalizeCameraUrl('http://', 'android')).toBeNull()
    expect(normalizeCameraUrl('192.168.0.15:8080/my stream', 'android')).toBeNull()
  })
})

describe('sanitizeCameraPrefs', () => {
  it('falls back to the webcam defaults', () => {
    expect(sanitizeCameraPrefs(null)).toEqual({
      source: 'webcam',
      androidUrl: '',
      iosUrl: '',
      previewVisible: true,
    })
  })

  it('keeps known sources and hides the preview only when asked', () => {
    expect(
      sanitizeCameraPrefs({
        source: 'ios',
        androidUrl: 'http://192.168.0.15:8080/video',
        iosUrl: 'http://192.168.1.5:8080',
        previewVisible: false,
      }),
    ).toEqual({
      source: 'ios',
      androidUrl: 'http://192.168.0.15:8080/video',
      iosUrl: 'http://192.168.1.5:8080',
      previewVisible: false,
    })
  })

  it('ignores unknown sources', () => {
    expect(sanitizeCameraPrefs({ source: 'usb' }).source).toBe('webcam')
  })
})
