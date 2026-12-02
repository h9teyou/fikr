import type { Ink, Theme } from './types'

export interface ThemeColors {
  bgApp: string
  canvas: string
  surface: string
  surfaceRaised: string
  text: string
  textSecondary: string
  textTertiary: string
  border: string
  borderStrong: string
  borderControl: string
  gridMinor: string
  gridMajor: string
  accent: string
  accentSoft: string
  accentSolid: string
  onAccent: string
  focus: string
  danger: string
  dangerSoft: string
  shadow: string
}

export const THEME_COLORS: Record<Theme, ThemeColors> = {
  light: {
    bgApp: '#F5F4EF',
    canvas: '#FCFBF7',
    surface: '#FFFFFF',
    surfaceRaised: '#FFFFFF',
    text: '#1D222B',
    textSecondary: '#596170',
    textTertiary: '#6B7484',
    border: '#E4E1D8',
    borderStrong: '#D2CEC2',
    borderControl: '#8E8A80',
    gridMinor: '#C9DAF0',
    gridMajor: '#AFC6E4',
    accent: '#2458D8',
    accentSoft: '#E8EEFC',
    accentSolid: '#2458D8',
    onAccent: '#FFFFFF',
    focus: '#1D49BA',
    danger: '#B93A36',
    dangerSoft: '#FBEAE8',
    shadow: 'rgba(29, 34, 43, 0.12)',
  },
  dark: {
    bgApp: '#0D1016',
    canvas: '#11151C',
    surface: '#171C24',
    surfaceRaised: '#222A36',
    text: '#E8ECF3',
    textSecondary: '#A6AFBE',
    textTertiary: '#8B96A8',
    border: '#262D38',
    borderStrong: '#36404E',
    borderControl: '#5A6A80',
    gridMinor: '#2E3B4F',
    gridMajor: '#3B4C63',
    accent: '#7DA2FF',
    accentSolid: '#3563DC',
    accentSoft: '#1C2A48',
    onAccent: '#FFFFFF',
    focus: '#9BB8FF',
    danger: '#FF8580',
    dangerSoft: '#3A1E1E',
    shadow: 'rgba(0, 0, 0, 0.45)',
  },
}

export const INK_COLORS: Record<Theme, Record<Ink, string>> = {
  light: {
    ink: '#1D222B',
    blue: '#2458D8',
    red: '#B93A36',
    green: '#2F6B45',
    orange: '#A55A12',
    purple: '#6B3FA0',
    pink: '#A83A6B',
    teal: '#146B6B',
  },
  dark: {
    ink: '#E8ECF3',
    blue: '#7DA2FF',
    red: '#FF8580',
    green: '#6FD39A',
    orange: '#F2A65A',
    purple: '#B79CFF',
    pink: '#FF9CC2',
    teal: '#5FD3CF',
  },
}

export const INK_LABELS: Record<Ink, { en: string; ru: string }> = {
  ink: { en: 'Ink', ru: 'Чернила' },
  blue: { en: 'Blue', ru: 'Синий' },
  red: { en: 'Red', ru: 'Красный' },
  green: { en: 'Green', ru: 'Зелёный' },
  orange: { en: 'Orange', ru: 'Оранжевый' },
  purple: { en: 'Purple', ru: 'Фиолетовый' },
  pink: { en: 'Pink', ru: 'Розовый' },
  teal: { en: 'Teal', ru: 'Бирюзовый' },
}

export const GRAPH_COLORS: Ink[] = ['blue', 'red', 'green', 'orange', 'purple', 'teal', 'pink', 'ink']

export function inkColor(theme: Theme, ink: Ink): string {
  return INK_COLORS[theme][ink]
}

export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value
  const r = Number.parseInt(full.slice(0, 2), 16)
  const g = Number.parseInt(full.slice(2, 4), 16)
  const b = Number.parseInt(full.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
