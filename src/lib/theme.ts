import type { Theme } from '../engine/types'
import { getBridge } from './bridge'

export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0D1016' : '#F5F4EF')
  try {
    getBridge().setTitleBarTheme(theme)
  } catch {
    // The browser build has no native title bar.
  }
}

export function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function systemLocale(): 'en' | 'ru' {
  const language = navigator.language?.toLowerCase() ?? 'en'
  return language.startsWith('ru') ? 'ru' : 'en'
}
